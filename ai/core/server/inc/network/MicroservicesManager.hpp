/*
** Talkup Project, 2025
** TalkUp.AI
** File description:
** This file defines the MicroservicesManager class, which is responsible
** for managing microservices in the TalkUp.AI server.
*/

#pragma once

#include <boost/beast/core.hpp>
#include <boost/beast/websocket.hpp>
#include <boost/asio/connect.hpp>
#include <boost/asio/ip/tcp.hpp>
#include <nlohmann/json.hpp>
#include <string>
#include <vector>
#include <unordered_map>
#include <iostream>
#include <fstream>
#include <thread>
#include <atomic>
#include <mutex>
#include <condition_variable>
#include <queue>
#include <memory>
#include <functional>
#include <future>

#include "ExceptionManager.hpp"
#include "WsTimedRead.hpp"

using ResponseCallback = std::function<void(const nlohmann::json&)>;

namespace talkup_network {
    class WsClientSession;

    class MicroservicesManager {
        public:
            /**
             * @brief Construct a new MicroservicesManager object
             *
             */
            MicroservicesManager() = default;

            /**
             * @brief Destroy the MicroservicesManager object
             *
             */
            ~MicroservicesManager() = default;

            /**
             * @brief Load the microservices information from a JSON file.
             *
             * @param file_path
             */
            static void load_microservices_info(
                const std::string &file_path = "../../services.json");

            /**
             * @brief Get the list of services.
             *
             * @return std::unordered_map<std::string, std::string>
             */
            static const std::unordered_map<std::string,
                std::unordered_map<std::string, std::string>>& get_services_list();

            /**
             * @brief Send audio data to the STS microservice.
             * This function will send the incoming audio chunk to the STS service for processing.
             * It will first check if the STS microservice is registered in the services list.
             * If it is, it will send a ping request to ensure the microservice is reachable.
             *
             * @param data Json data containing the audio information to be sent to the STS microservice.
             */
            static void send_to_sts_microservice(
                const nlohmann::json &data,
                ResponseCallback callback,
                const std::shared_ptr<WsClientSession> &client_session = nullptr);

            /**
             * @brief Drop pending async VA replies for a disconnected browser session.
             */
            static void cancel_va_followups_for_client(
                const std::shared_ptr<WsClientSession> &client_session);

            /**
             * @brief Push structured simulation context (company, job offer) to STS for one interview.
             * @return true if STS acknowledged registration.
             */
            static bool send_simulation_context_to_sts(
                const std::string &interview_id,
                const nlohmann::json &context_data);

            /**
             * @brief Notify STS that an interview session ended (triggers VA finalize).
             *
             * Queued for the STS worker, even while the STS is down: it runs
             * after that worker's queued turns, reconnects first if needed, and
             * is dropped (logged) if the STS is still unreachable.
             */
            static void send_session_end_to_sts(const std::string &interview_id);

            /**
             * @brief Ask STS to cancel a candidate's turn whose reply is not heard yet (#321).
             * Queues the cancel and wakes the STS worker, which writes it: between
             * the reads of the job in progress, or right away when idle. Dropped
             * when the STS is not connected.
             */
            static void send_turn_cancel_to_sts(
                const std::string &interview_id,
                const std::string &turn_id);

            /**
             * @brief Request STS to generate the proactive opening greeting.
             */
            static void send_session_start_to_sts(
                const nlohmann::json &data,
                ResponseCallback callback,
                const std::shared_ptr<WsClientSession> &client_session = nullptr);

            /**
             * @brief Initialize WebSocket connections to all registered microservices.
             * It's establishes persistent WebSocket connections to each microservice
             * defined in the services list. It handles connection setup, error reporting,
             * and maintains the connection state for future communications.
             */
            static void initialize_ws_service_connections();

            /**
             * @brief Extract chunk values from the provided data JSON.
             * This function processes the input JSON to retrieve audio chunk data,
             * handling various possible structures of the input.
             *
             * @param data The input JSON containing audio data.
             * @return nlohmann::json The extracted chunk values.
             */
            static nlohmann::json get_chunks_val_from_data(const nlohmann::json &data);

            /**
             * @brief Ping a specific microservice to check its availability.
             *
             * @param service_name The name of the microservice to ping.
             * @return true if the service responds to the ping, false otherwise.
             */
            static bool ping_service(const std::string &service_name);

            /**
             * @brief Gracefully stop workers and close all WS connections.
             */
            static void shutdown();

        protected:
        private:
            struct WebSocketConnection {
                enum class StsJobKind {
                    StreamChunk,
                    SimulationContext,
                    SessionStart,
                    SessionEnd,
                };

                struct StsJob {
                    StsJobKind kind = StsJobKind::StreamChunk;
                    nlohmann::json data;
                    ResponseCallback callback;
                    std::weak_ptr<WsClientSession> client_session;
                    std::string interview_id;
                    nlohmann::json context_data;
                    std::shared_ptr<std::promise<bool>> context_promise;
                };

                std::shared_ptr<boost::asio::io_context> io_context;
                std::shared_ptr<boost::beast::websocket::stream<boost::beast::tcp_stream>> ws;
                bool is_connected = false;
                std::mutex io_mutex;
                // Read left pending by a timed-out wait on ws (see WsTimedRead.hpp).
                std::shared_ptr<PendingWsRead> pending_read;
                // True from a failed reconnect until the next success, so an
                // outage is logged once and not on every retry. Guarded by io_mutex.
                bool reconnect_failing = false;
                std::queue<StsJob> job_queue;
                std::thread worker_thread;
                // The only thread allowed to connect and run jobs (#317).
                // Set under __ws_mutex when the worker starts.
                std::thread::id worker_id;
                std::mutex queue_mutex;
                std::condition_variable queue_cv;
                bool worker_running = false;
            };

            /**
             * @brief Drop the service's stream and open a new one.
             *
             * Only the service's worker thread calls this (from a job or its idle
             * tick), and never with __ws_mutex held: it takes the connection's
             * io_mutex, then __ws_mutex for short updates (#317).
             *
             * @return true if the service is connected again.
             */
            static bool reconnect_service_connection(const std::string& service_name);

            /**
             * @brief Write the waiting turn_cancel messages while no job runs (#321).
             *
             * STS worker only. Drops them when the STS is not connected, so a
             * cancel for a lost stream does not keep the worker awake.
             */
            static void flush_idle_sts_outbox();

            /**
             * @brief Get the service's stream for a job, reconnecting first if it is down.
             *
             * Worker thread only, never with __ws_mutex held. This is the one
             * place jobs reconnect: they must not reconnect on their own (#317).
             *
             * @return false if the service is still unreachable.
             */
            static bool acquire_service_stream(
                const std::string &service_name,
                std::shared_ptr<MicroserviceWs> &ws,
                std::mutex *&io_mutex,
                std::shared_ptr<PendingWsRead> &pending_read);

            /**
             * @brief Queue a job for the service's worker.
             *
             * @param require_connected Refuse the job while the service is down,
             * so the caller can answer at once instead of waiting for a reconnect.
             * @return false if the job was refused.
             */
            static bool enqueue_service_job(
                const std::string &service_name,
                WebSocketConnection::StsJob &&job,
                bool require_connected);

            /**
             * @brief Worker idle tick: reconnect a dropped service, or ping a live one
             * and reconnect if the ping fails.
             */
            static void maintain_service_connection(const std::string &service_name);

            static inline std::unordered_map<std::string,
                std::unordered_map<std::string, std::string>> __services_list;

            static inline std::unordered_map<std::string, WebSocketConnection> __ws_connections;
            // Guards __ws_connections and each connection's fields, for short
            // updates only: never hold it across network I/O, a join, or a call
            // that takes it again (reconnect_service_connection,
            // connect_to_service, acquire_service_stream, ping_service,
            // maintain_service_connection, stop_service_worker,
            // enqueue_service_job, initialize_ws_service_connections,
            // shutdown). Lock order: a connection's io_mutex, then
            // __ws_mutex, then its queue_mutex.
            static inline std::mutex __ws_mutex;

            /**
             * @brief Connect to a single microservice via WebSocket.
             *
             * The TCP connect and the handshake run without __ws_mutex, which is
             * only taken to install the new stream. Never call it with
             * __ws_mutex held.
             *
             * @param service_name The name of the service to connect to.
             * @param service_info The connection information (IP, Port, RouteWs).
             * @throw std::exception if the service can't be reached.
             */
            static void connect_to_service(
                const std::string &service_name,
                const std::unordered_map<std::string, std::string> &service_info);

            /**
             * @brief Create and start a worker thread for processing service jobs.
             *
             * The caller holds __ws_mutex.
             *
             * @param service_name The name of the service.
             */
            static void create_service_worker(const std::string &service_name);

            /**
             * @brief Stop the worker thread for a specific microservice.
             */
            static void stop_service_worker(const std::string &service_name);

            /**
             * @brief Process a job for the STS microservice.
             *
             * @param data The JSON data containing the job information.
             */
            static void process_sts_job(
                const nlohmann::json &data,
                ResponseCallback callback,
                const std::weak_ptr<WsClientSession> &client_session = {});

            static void process_session_start_job(
                const nlohmann::json &data,
                ResponseCallback callback,
                const std::weak_ptr<WsClientSession> &client_session = {});

            static void process_simulation_context_job(
                const std::string &interview_id,
                const nlohmann::json &context_data,
                const std::shared_ptr<std::promise<bool>> &result_promise);

            static void process_session_end_job(const std::string &interview_id);
    };
}
