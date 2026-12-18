/*
** Talkup Project, 2025
** TalkUp.AI
** File description:
** Implementation of the MicroservicesManager class
*/

#include "MicroservicesManager.hpp"

#include "StsOutbox.hpp"
#include "WsClientSession.hpp"

#include <algorithm>
#include <atomic>
#include <cassert>
#include <chrono>
#include <future>
#include <unordered_map>

namespace {
    std::atomic<uint64_t> g_sts_request_id{0};
    // How often an idle worker checks its connection, and retries a dropped one.
    constexpr auto kWorkerIdleTick = std::chrono::seconds(5);
    // Limit on each step of opening a connection (TCP connect, handshake).
    constexpr auto kServiceConnectTimeout = std::chrono::seconds(5);

    // Runs io until `done` or the timeout. On timeout, closes the socket so the
    // pending operation ends, and throws: the half-open stream is discarded.
    void run_until_done_or_throw(
        boost::asio::io_context &io,
        talkup_network::MicroserviceWs &ws,
        const bool &done,
        const boost::system::error_code &ec,
        const char *step)
    {
        io.restart();
        io.run_for(kServiceConnectTimeout);
        if (!done) {
            boost::system::error_code ignored;
            boost::beast::get_lowest_layer(ws).socket().close(ignored);
            io.restart();
            io.run();
            throw boost::system::system_error(boost::beast::error::timeout, step);
        }
        if (ec)
            throw boost::system::system_error(ec, step);
    }

    // Closes and frees a stream nobody else uses any more. A graceful close
    // sends the close frame and waits at most 1 s for the reply; the socket is
    // closed either way, so a peer that is gone can't hold the caller.
    void close_service_stream(
        std::shared_ptr<talkup_network::MicroserviceWs> ws,
        std::shared_ptr<boost::asio::io_context> io,
        bool graceful)
    {
        if (ws) {
            if (graceful && io && ws->is_open()) {
                ws->async_close(boost::beast::websocket::close_code::normal,
                    [](boost::system::error_code) {});
                io->restart();
                io->run_for(std::chrono::seconds(1));
            }
            boost::system::error_code ignored;
            boost::beast::get_lowest_layer(*ws).socket().close(ignored);
        }
        // The stream before its io_context: its socket is closed through the
        // context's services, so the reverse order uses freed memory.
        ws.reset();
        io.reset();
    }
    constexpr int kStsVaFollowupMs = 5000;
    // Messages that cannot wait for the job in progress (turn_cancel, #321).
    talkup_network::StsOutbox g_sts_outbox;
    // A job owning the STS stream reads in slices this long, and writes the
    // outbox in between: a turn_cancel waits at most this long during a job.
    constexpr int kStsReadSliceMs = 250;
    // A registered VA follow-up that never receives its va_result would otherwise
    // linger forever; expire entries older than this so the map cannot grow
    // unbounded on slow/failed VA calls.
    constexpr int kStsVaFollowupTtlMs = 30000;
    std::mutex g_sts_va_followup_mutex;
    struct StsVaFollowup {
        ResponseCallback callback;
        std::weak_ptr<talkup_network::WsClientSession> client_session;
        std::chrono::steady_clock::time_point registered_at;
    };
    std::unordered_map<uint64_t, StsVaFollowup> g_sts_va_followup_callbacks;

    // Caller must hold g_sts_va_followup_mutex.
    void evict_expired_sts_va_followups_locked()
    {
        const auto now = std::chrono::steady_clock::now();
        for (auto it = g_sts_va_followup_callbacks.begin();
             it != g_sts_va_followup_callbacks.end();) {
            const auto age = std::chrono::duration_cast<std::chrono::milliseconds>(
                now - it->second.registered_at).count();
            if (age >= kStsVaFollowupTtlMs) {
                std::cout << "[MicroservicesManager] Expiring stale VA follow-up request_id="
                          << it->first << std::endl;
                it = g_sts_va_followup_callbacks.erase(it);
            } else {
                ++it;
            }
        }
    }

    void register_sts_va_followup(
        uint64_t request_id,
        const ResponseCallback &callback,
        const std::weak_ptr<talkup_network::WsClientSession> &client_session)
    {
        if (!callback)
            return;
        auto session = client_session.lock();
        if (!session || !session->is_open())
            return;
        std::lock_guard<std::mutex> lock(g_sts_va_followup_mutex);
        evict_expired_sts_va_followups_locked();
        g_sts_va_followup_callbacks[request_id] =
            StsVaFollowup{callback, client_session, std::chrono::steady_clock::now()};
    }

    bool try_dispatch_sts_va_followup(const nlohmann::json &msg_json)
    {
        if (msg_json.value("type", "") != "va_result")
            return false;
        if (!msg_json.contains("request_id"))
            return false;

        const uint64_t response_id = msg_json.value("request_id", static_cast<uint64_t>(0));
        StsVaFollowup followup;
        {
            std::lock_guard<std::mutex> lock(g_sts_va_followup_mutex);
            evict_expired_sts_va_followups_locked();
            auto it = g_sts_va_followup_callbacks.find(response_id);
            if (it == g_sts_va_followup_callbacks.end())
                return false;
            followup = it->second;
            g_sts_va_followup_callbacks.erase(it);
        }

        auto session = followup.client_session.lock();
        if (!session || !session->is_open())
            return false;

        std::cout << "[MicroservicesManager] Forwarding async VA follow-up request_id="
                  << response_id << std::endl;
        followup.callback(msg_json);
        return true;
    }

    void cancel_va_followups_for_client_locked(
        const std::shared_ptr<talkup_network::WsClientSession> &client_session)
    {
        if (!client_session)
            return;
        for (auto it = g_sts_va_followup_callbacks.begin();
             it != g_sts_va_followup_callbacks.end();) {
            auto bound = it->second.client_session.lock();
            if (!bound || bound.get() == client_session.get()) {
                it = g_sts_va_followup_callbacks.erase(it);
            } else {
                ++it;
            }
        }
    }

    nlohmann::json extract_text_from_sts_response(const nlohmann::json &data)
    {
        if (data.is_string()) {
            return data.get<std::string>();
        }

        if (data.is_object() && data.contains("text") && data["text"].is_string()) {
            return data["text"];
        }

        if (data.is_object() && data.contains("data") && data["data"].is_object() &&
            data["data"].contains("text") && data["data"]["text"].is_string()) {
            return data["data"]["text"];
        }

        if (data.is_object() && data.contains("data") && data["data"].is_string()) {
            return data["data"];
        }

        return "";
    }
}

void talkup_network::MicroservicesManager::load_microservices_info(
    const std::string &file_path)
{
    try
    {
        std::ifstream file(file_path);
        nlohmann::json info;

        if (!file.is_open())
            throw std::ios_base::failure("Failed to open file: " + file_path);
        file >> info;
        for (auto &[k, lv] : info.items()) {
            for (auto &[lvk, value] : lv.items())
                __services_list[k][lvk] = value;
        }
        file.close();
    }
    catch(const std::exception& e)
    {
        std::cerr << e.what() << std::endl;
    }
}

const std::unordered_map<std::string, std::unordered_map<std::string, std::string>>&
    talkup_network::MicroservicesManager::get_services_list()
{
    return __services_list;
}

void talkup_network::MicroservicesManager::connect_to_service(
    const std::string &service_name,
    const std::unordered_map<std::string, std::string> &service_info)
{
    // Connect without __ws_mutex: a slow or missing host must not stall every
    // other thread (#317). The lock is only taken to install the new stream.
    auto io_context = std::make_shared<boost::asio::io_context>();
    auto ws = std::make_shared<MicroserviceWs>(*io_context);

    // The name lookup isn't bounded: getaddrinfo blocks and asio can't cancel
    // it. A stopped container's name takes a few seconds to fail (2.5-4 s on
    // Docker Desktop), so retries against a stopped STS come every ~9 s.
    boost::asio::ip::tcp::resolver resolver{*io_context};
    auto const results = resolver.resolve(service_info.at("Ip"), service_info.at("Port"));

    // Bounded: a host that drops the SYN or stalls the upgrade would otherwise
    // hold the worker, the only thread that reconnects, for minutes or for good.
    bool done = false;
    boost::system::error_code ec;
    boost::beast::get_lowest_layer(*ws).async_connect(results,
        [&](boost::system::error_code e, const boost::asio::ip::tcp::endpoint &) { ec = e; done = true; });
    run_until_done_or_throw(*io_context, *ws, done, ec, "connect");

    done = false;
    ws->async_handshake(service_info.at("Ip"), service_info.at("RouteWs"),
        [&](boost::system::error_code e) { ec = e; done = true; });
    run_until_done_or_throw(*io_context, *ws, done, ec, "handshake");

    {
        std::lock_guard<std::mutex> lock(__ws_mutex);
        auto &conn = __ws_connections[service_name];
        conn.io_context = io_context;
        conn.ws = ws;
        conn.pending_read = std::make_shared<PendingWsRead>();
        conn.is_connected = true;
    }
    // Do not run io_context on a second thread: sync read/write must stay on the worker thread.

    std::cout << "[Server] Successfully connected to " << service_name
        << " at " << service_info.at("Ip") << ":" << service_info.at("Port")
        << service_info.at("RouteWs") << std::endl;
}

void talkup_network::MicroservicesManager::create_service_worker(
    const std::string &service_name)
{
    auto& conn = __ws_connections[service_name];

    if (conn.worker_running)
        return;

    conn.worker_running = true;
    conn.worker_thread = std::thread([service_name]() {
        // The worker is the only thread that connects (#317): first right away,
        // then from its idle tick.
        talkup_network::MicroservicesManager::maintain_service_connection(service_name);
        while (true) {
            talkup_network::MicroservicesManager::WebSocketConnection *conn_ptr = nullptr;
            {
                std::lock_guard<std::mutex> lock(__ws_mutex);
                auto it = __ws_connections.find(service_name);
                if (it == __ws_connections.end()) break;
                conn_ptr = &it->second;
            }
            if (!conn_ptr) break;

            talkup_network::MicroservicesManager::WebSocketConnection::StsJob job;
            {
                std::unique_lock<std::mutex> qlock(conn_ptr->queue_mutex);
                // The STS worker also wakes for a turn_cancel (#321).
                const bool is_sts = service_name == "sts";
                if (!conn_ptr->queue_cv.wait_for(qlock, kWorkerIdleTick,
                    [conn_ptr, is_sts]{
                        return !conn_ptr->worker_running || !conn_ptr->job_queue.empty()
                            || (is_sts && !g_sts_outbox.empty());
                    })) {
                    if (!conn_ptr->worker_running) break;
                    qlock.unlock();
                    talkup_network::MicroservicesManager::maintain_service_connection(service_name);
                    continue;
                }
                if (!conn_ptr->worker_running) break;
                if (conn_ptr->job_queue.empty()) {
                    qlock.unlock();
                    if (is_sts)
                        flush_idle_sts_outbox();
                    continue;
                }
                job = std::move(conn_ptr->job_queue.front());
                conn_ptr->job_queue.pop();
            }
            try {
                if (job.kind == WebSocketConnection::StsJobKind::SimulationContext) {
                    process_simulation_context_job(
                        job.interview_id,
                        job.context_data,
                        job.context_promise);
                } else if (job.kind == WebSocketConnection::StsJobKind::SessionEnd) {
                    process_session_end_job(job.interview_id);
                } else if (job.kind == WebSocketConnection::StsJobKind::SessionStart) {
                    process_session_start_job(job.data, std::move(job.callback), job.client_session);
                } else {
                    process_sts_job(job.data, std::move(job.callback), job.client_session);
                }
            } catch (const std::exception &e) {
                std::cerr << "[MicroservicesManager] Worker error for service "
                          << service_name << ": " << e.what() << std::endl;
            }
        }
    });
    // Set under __ws_mutex, held by the caller: the worker reads it under the
    // same lock, so it sees this value.
    conn.worker_id = conn.worker_thread.get_id();
}

void talkup_network::MicroservicesManager::initialize_ws_service_connections()
{
    // Each worker connects on its own thread, so a missing service doesn't
    // delay the others, and keeps retrying one that isn't up yet (#317).
    std::lock_guard<std::mutex> lock(__ws_mutex);
    for (const auto &[service_name, service_info] : __services_list)
        create_service_worker(service_name);
}

nlohmann::json talkup_network::MicroservicesManager::get_chunks_val_from_data(
    const nlohmann::json &data)
{
    nlohmann::json chunk_val;

    if (data.is_string()) {
        chunk_val = data.get<std::string>();
    } else if (data.is_object() && data.contains("chunk") && data["chunk"].is_string()) {
        chunk_val = data["chunk"];
    } else if (data.is_object() && data.contains("data") && data["data"].is_object() &&
        data["data"].contains("chunk") && data["data"]["chunk"].is_string()) {
            chunk_val = data["data"]["chunk"];
    } else if (data.is_object() && data.contains("data") && data["data"].is_string()) {
        chunk_val = data["data"];
    } else {
        std::cerr << "[MicroservicesManager] Warning: unexpected `data` shape when extracting chunks: " << data.dump() << std::endl;
        chunk_val = data.is_string() ? data.get<std::string>() : data.dump();
    }
    return chunk_val;
}

bool talkup_network::MicroservicesManager::reconnect_service_connection(
    const std::string &service_name)
{
    std::unordered_map<std::string, std::string> service_info;
    WebSocketConnection *conn = nullptr;
    {
        std::lock_guard<std::mutex> lock(__ws_mutex);
        auto info_it = __services_list.find(service_name);
        if (info_it == __services_list.end())
            return false;
        service_info = info_it->second;
        // Elements of an unordered_map keep their address, and connections
        // are never erased.
        conn = &__ws_connections[service_name];
        assert(conn->worker_id == std::this_thread::get_id()
            && "only the service's worker reconnects (#317)");
    }

    // Jobs run on this same thread, so nothing waits on this lock today: it
    // keeps the stream from being used while it is replaced if that changes.
    std::lock_guard<std::mutex> io_lock(conn->io_mutex);

    std::shared_ptr<MicroserviceWs> old_ws;
    std::shared_ptr<boost::asio::io_context> old_io_context;
    {
        std::lock_guard<std::mutex> lock(__ws_mutex);
        old_ws = std::move(conn->ws);
        old_io_context = std::move(conn->io_context);
        conn->pending_read.reset();
        conn->is_connected = false;
    }
    // No close handshake: the stream failed, and its peer may be gone.
    const bool had_stream = old_ws != nullptr;
    close_service_stream(std::move(old_ws), std::move(old_io_context), false);

    const char *action = had_stream ? "Reconnecting to " : "Connecting to ";
    if (!conn->reconnect_failing)
        std::cout << "[MicroservicesManager] " << action << service_name << "..." << std::endl;
    try {
        connect_to_service(service_name, service_info);
    } catch (const std::exception &e) {
        if (!conn->reconnect_failing) {
            std::cerr << "[MicroservicesManager] " << action << service_name
                      << " failed: " << e.what() << ". Retrying every "
                      << kWorkerIdleTick.count() << " s." << std::endl;
        }
        conn->reconnect_failing = true;
        return false;
    }
    conn->reconnect_failing = false;
    return true;
}

bool talkup_network::MicroservicesManager::acquire_service_stream(
    const std::string &service_name,
    std::shared_ptr<MicroserviceWs> &ws,
    std::mutex *&io_mutex,
    std::shared_ptr<PendingWsRead> &pending_read)
{
    for (int attempt = 0; attempt < 2; ++attempt) {
        {
            std::lock_guard<std::mutex> lock(__ws_mutex);
            auto it = __ws_connections.find(service_name);
            if (it != __ws_connections.end()) {
                auto &conn = it->second;
                assert(conn.worker_id == std::this_thread::get_id()
                    && "only the service's worker runs jobs (#317)");
                if (conn.is_connected && conn.ws && conn.ws->is_open() && conn.pending_read) {
                    ws = conn.ws;
                    io_mutex = &conn.io_mutex;
                    pending_read = conn.pending_read;
                    return true;
                }
                conn.is_connected = false;
            }
        }
        // __ws_mutex is released here: reconnecting takes it again.
        if (attempt == 0 && !reconnect_service_connection(service_name))
            return false;
    }
    return false;
}

void talkup_network::MicroservicesManager::maintain_service_connection(
    const std::string &service_name)
{
    bool connected = false;
    {
        std::lock_guard<std::mutex> lock(__ws_mutex);
        auto it = __ws_connections.find(service_name);
        if (it == __ws_connections.end())
            return;
        connected = it->second.is_connected && it->second.ws && it->second.ws->is_open();
    }

    if (connected && ping_service(service_name))
        return;
    reconnect_service_connection(service_name);
}

static bool read_sts_json_message(
    talkup_network::MicroserviceWs &ws,
    const std::shared_ptr<talkup_network::PendingWsRead> &pending_read,
    nlohmann::json &out,
    int timeout_ms)
{
    // Every caller owns the stream and loops on its own deadline: a short
    // slice lets the outbox out while it waits.
    g_sts_outbox.flush(ws);
    std::string msg;
    if (!talkup_network::read_ws_message_for(
            ws, pending_read, msg, std::min(timeout_ms, kStsReadSliceMs)))
        return false;
    try {
        out = nlohmann::json::parse(msg);
    } catch (const std::exception &) {
        std::cerr << "[MicroservicesManager] Ignoring non-JSON STS message" << std::endl;
        return false;
    }
    return true;
}

bool talkup_network::MicroservicesManager::ping_service(
    const std::string &service_name)
{
    std::string service_id = service_name;
    std::transform(service_id.begin(), service_id.end(), service_id.begin(), ::toupper);
    std::shared_ptr<boost::beast::websocket::stream<boost::beast::tcp_stream>> ws;
    std::mutex *io_mutex = nullptr;
    std::shared_ptr<PendingWsRead> pending_read;
    {
        std::lock_guard<std::mutex> lock(__ws_mutex);
        auto it = __ws_connections.find(service_name);

        if (it == __ws_connections.end() || !it->second.is_connected) {
            std::cerr << "[MicroservicesManager] Service " << service_name << " connection not available" << std::endl;
            return false;
        }
        if (!it->second.ws || !it->second.ws->is_open()) {
            std::cerr << "[MicroservicesManager] Service " << service_name << " WebSocket connection is closed" << std::endl;
            it->second.is_connected = false;
            return false;
        }
        ws = it->second.ws;
        io_mutex = &it->second.io_mutex;
        pending_read = it->second.pending_read;
    }

    if (io_mutex == nullptr) {
        std::cerr << "[MicroservicesManager] Missing IO mutex for service " << service_name << std::endl;
        return false;
    }

    std::lock_guard<std::mutex> io_lock(*io_mutex);
    try {
        nlohmann::json ping_json = {{"services", {service_id}}, {"type", "ping"}, {"timestamp", std::time(nullptr)},
            {"data", nlohmann::json::object()}};
        ws->write(boost::asio::buffer(ping_json.dump()));

        const int timeout_ms = 5000;

        // STS may have a stranded va_result ahead of the pong reply. Keep reading
        // until pong or timeout, dispatching VA follow-ups instead of dropping them.
        if (service_name == "sts") {
            const auto deadline = std::chrono::steady_clock::now()
                + std::chrono::milliseconds(timeout_ms);

            while (std::chrono::steady_clock::now() < deadline) {
                const int remaining_ms = static_cast<int>(
                    std::chrono::duration_cast<std::chrono::milliseconds>(
                        deadline - std::chrono::steady_clock::now()).count());
                if (remaining_ms <= 0)
                    break;

                nlohmann::json msg_json;
                if (!read_sts_json_message(*ws, pending_read, msg_json, remaining_ms))
                    continue;

                const std::string msg_type = msg_json.value("type", "");
                if (msg_type == "pong") {
                    std::cout << "[MicroservicesManager] Service " << service_name
                              << " is reachable." << std::endl;
                    return true;
                }

                if (try_dispatch_sts_va_followup(msg_json))
                    continue;

                if (msg_type == "simulation_context_ack")
                    continue;

                std::cout << "[MicroservicesManager] Ping read non-pong STS message type="
                          << msg_type << ", waiting for pong" << std::endl;
            }

            std::cerr << "[MicroservicesManager] Ping timeout for service " << service_name << std::endl;
            return false;
        }

        std::string pong_msg;
        if (!talkup_network::read_ws_message_for(*ws, pending_read, pong_msg, timeout_ms)) {
            std::cerr << "[MicroservicesManager] Ping timeout for service " << service_name << std::endl;
            return false;
        }

        nlohmann::json pong_json = nlohmann::json::parse(pong_msg);

        if (pong_json["type"] != "pong") {
            std::cerr << "[MicroservicesManager] Service " << service_name << " did not respond with pong" << std::endl;
            return false;
        }
        std::cout << "[MicroservicesManager] Service " << service_name << " is reachable." << std::endl;
        return true;
    } catch (const std::exception &e) {
        std::cerr << "[MicroservicesManager] Exception while pinging service "
                  << service_name << ": " << e.what() << std::endl;
        return false;
    }
}

bool talkup_network::MicroservicesManager::enqueue_service_job(
    const std::string &service_name,
    WebSocketConnection::StsJob &&job,
    bool require_connected)
{
    std::lock_guard<std::mutex> lock(__ws_mutex);
    auto it = __ws_connections.find(service_name);
    if (it == __ws_connections.end() || !it->second.worker_running)
        return false;
    if (require_connected && !it->second.is_connected)
        return false;
    {
        std::lock_guard<std::mutex> qlock(it->second.queue_mutex);
        it->second.job_queue.push(std::move(job));
    }
    it->second.queue_cv.notify_one();
    return true;
}

void talkup_network::MicroservicesManager::send_to_sts_microservice(
    const nlohmann::json &data, ResponseCallback callback,
    const std::shared_ptr<WsClientSession> &client_session)
{
    WebSocketConnection::StsJob job;
    job.kind = WebSocketConnection::StsJobKind::StreamChunk;
    job.data = data;
    job.callback = callback;
    if (client_session)
        job.client_session = client_session;

    if (enqueue_service_job("sts", std::move(job), true)) {
        std::cout << "[MicroservicesManager] Enqueued STS job (queue size pending)" << std::endl;
        return;
    }
    std::cerr << "[MicroservicesManager] STS connection not available" << std::endl;
    if (callback)
        callback(nlohmann::json{{"error", "STS connection not available"}});
}

void talkup_network::MicroservicesManager::send_session_start_to_sts(
    const nlohmann::json &data,
    ResponseCallback callback,
    const std::shared_ptr<WsClientSession> &client_session)
{
    WebSocketConnection::StsJob job;
    job.kind = WebSocketConnection::StsJobKind::SessionStart;
    job.data = data;
    job.callback = callback;
    if (client_session)
        job.client_session = client_session;

    if (enqueue_service_job("sts", std::move(job), true)) {
        std::cout << "[MicroservicesManager] Enqueued STS session_start job" << std::endl;
        return;
    }
    std::cerr << "[MicroservicesManager] STS connection not available" << std::endl;
    if (callback)
        callback(nlohmann::json{{"error", "STS connection not available"}});
}

void talkup_network::MicroservicesManager::send_session_end_to_sts(
    const std::string &interview_id)
{
    if (interview_id.empty())
        return;

    WebSocketConnection::StsJob job;
    job.kind = WebSocketConnection::StsJobKind::SessionEnd;
    job.interview_id = interview_id;
    // Queued even while the STS is down: the job reconnects first.
    if (!enqueue_service_job("sts", std::move(job), false))
        std::cerr << "[MicroservicesManager] No STS worker for session_end" << std::endl;
}

void talkup_network::MicroservicesManager::process_session_end_job(
    const std::string &interview_id)
{
    try {
        std::shared_ptr<MicroserviceWs> ws;
        std::mutex *io_mutex = nullptr;
        std::shared_ptr<PendingWsRead> pending_read;
        if (!acquire_service_stream("sts", ws, io_mutex, pending_read)) {
            std::cerr << "[MicroservicesManager] STS connection not available for session_end"
                      << std::endl;
            return;
        }

        std::unique_lock<std::mutex> io_lock(*io_mutex);
        // A turn_cancel queued before this job goes out before it.
        g_sts_outbox.flush(*ws);
        nlohmann::json payload = {
            {"services", {"STS"}},
            {"type", "session_end"},
            {"interview_id", interview_id},
            {"stream_id", interview_id},
            {"timestamp", std::time(nullptr)},
            {"data", nlohmann::json::object()},
        };
        ws->write(boost::asio::buffer(payload.dump()));
        std::cout << "[MicroservicesManager] Sent session_end interview_id="
                  << interview_id << std::endl;
    } catch (const std::exception &e) {
        std::cerr << "[MicroservicesManager] session_end exception: " << e.what() << std::endl;
    }
}

void talkup_network::MicroservicesManager::send_turn_cancel_to_sts(
    const std::string &interview_id,
    const std::string &turn_id)
{
    if (interview_id.empty() || turn_id.empty())
        return;

    nlohmann::json payload = {
        {"services", {"STS"}},
        {"type", "turn_cancel"},
        {"interview_id", interview_id},
        {"stream_id", interview_id},
        {"turn_id", turn_id},
        {"timestamp", std::time(nullptr)},
    };

    std::lock_guard<std::mutex> lock(__ws_mutex);
    auto it = __ws_connections.find("sts");
    // The turn being cancelled went out on the stream in use: once it is
    // lost, so is the turn, and the cancel has nothing left to do.
    if (it == __ws_connections.end() || !it->second.worker_running || !it->second.is_connected)
        return;
    // Only the worker writes to the stream (#317): it sends the outbox between
    // the reads of the job in progress, or when this wakes it.
    {
        std::lock_guard<std::mutex> qlock(it->second.queue_mutex);
        g_sts_outbox.push(payload.dump());
    }
    it->second.queue_cv.notify_one();
}

void talkup_network::MicroservicesManager::flush_idle_sts_outbox()
{
    std::shared_ptr<MicroserviceWs> ws;
    std::mutex *io_mutex = nullptr;
    {
        std::lock_guard<std::mutex> lock(__ws_mutex);
        auto it = __ws_connections.find("sts");
        if (it == __ws_connections.end())
            return;
        assert(it->second.worker_id == std::this_thread::get_id()
            && "only the STS worker writes the outbox (#317)");
        if (!it->second.is_connected || !it->second.ws || !it->second.ws->is_open()) {
            g_sts_outbox.clear();
            return;
        }
        ws = it->second.ws;
        io_mutex = &it->second.io_mutex;
    }

    try {
        std::lock_guard<std::mutex> io_lock(*io_mutex);
        const std::size_t sent = g_sts_outbox.flush(*ws);
        if (sent > 0)
            std::cout << "[MicroservicesManager] Sent " << sent << " turn_cancel" << std::endl;
    } catch (const std::exception &e) {
        // flush has already dropped what it could not write; the next job or
        // idle tick finds the stream closed and reconnects.
        std::cerr << "[MicroservicesManager] turn_cancel exception: " << e.what() << std::endl;
    }
}

void talkup_network::MicroservicesManager::cancel_va_followups_for_client(
    const std::shared_ptr<WsClientSession> &client_session)
{
    std::lock_guard<std::mutex> lock(g_sts_va_followup_mutex);
    cancel_va_followups_for_client_locked(client_session);
}

bool talkup_network::MicroservicesManager::send_simulation_context_to_sts(
    const std::string &interview_id,
    const nlohmann::json &context_data)
{
    if (interview_id.empty()) {
        std::cerr << "[MicroservicesManager] simulation_context: missing interview_id" << std::endl;
        return false;
    }

    auto result_promise = std::make_shared<std::promise<bool>>();
    std::future<bool> result_future = result_promise->get_future();

    WebSocketConnection::StsJob job;
    job.kind = WebSocketConnection::StsJobKind::SimulationContext;
    job.interview_id = interview_id;
    job.context_data = context_data;
    job.context_promise = result_promise;

    if (!enqueue_service_job("sts", std::move(job), true)) {
        std::cerr << "[MicroservicesManager] STS connection not available for simulation_context" << std::endl;
        return false;
    }
    std::cout << "[MicroservicesManager] Enqueued simulation_context for interview_id="
              << interview_id << std::endl;

    constexpr int timeout_ms = 15000;
    if (result_future.wait_for(std::chrono::milliseconds(timeout_ms)) != std::future_status::ready) {
        std::cerr << "[MicroservicesManager] simulation_context ack timeout for "
                  << interview_id << std::endl;
        return false;
    }

    return result_future.get();
}

void talkup_network::MicroservicesManager::process_simulation_context_job(
    const std::string &interview_id,
    const nlohmann::json &context_data,
    const std::shared_ptr<std::promise<bool>> &result_promise)
{
    auto complete = [&](bool ok) {
        if (result_promise)
            result_promise->set_value(ok);
    };

    try {
        std::shared_ptr<MicroserviceWs> ws;
        std::mutex *io_mutex = nullptr;
        std::shared_ptr<PendingWsRead> pending_read;
        if (!acquire_service_stream("sts", ws, io_mutex, pending_read)) {
            std::cerr << "[MicroservicesManager] STS connection not available for simulation_context" << std::endl;
            complete(false);
            return;
        }

        std::unique_lock<std::mutex> io_lock(*io_mutex);
        // A turn_cancel queued before this job goes out before it.
        g_sts_outbox.flush(*ws);
        const uint64_t request_id = ++g_sts_request_id;
        nlohmann::json payload = {
            {"services", {"STS"}},
            {"type", "simulation_context"},
            {"request_id", request_id},
            {"interview_id", interview_id},
            {"timestamp", std::time(nullptr)},
            {"data", context_data},
        };
        ws->write(boost::asio::buffer(payload.dump()));
        std::cout << "[MicroservicesManager] Sent simulation_context request_id="
                  << request_id << " interview_id=" << interview_id << std::endl;

        const int timeout_ms = 15000;
        const auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(timeout_ms);

        while (std::chrono::steady_clock::now() < deadline) {
            const int remaining_ms = static_cast<int>(std::chrono::duration_cast<std::chrono::milliseconds>(
                deadline - std::chrono::steady_clock::now()).count());
            if (remaining_ms <= 0)
                break;

            nlohmann::json msg_json;
            if (!read_sts_json_message(*ws, pending_read, msg_json, std::min(remaining_ms, 5000)))
                continue;

            const std::string msg_type = msg_json.value("type", "");
            if (msg_type == "pong")
                continue;

            if (msg_json.contains("request_id")) {
                const uint64_t response_id = msg_json.value("request_id", static_cast<uint64_t>(0));
                if (response_id != request_id)
                    continue;
            } else if (msg_type != "simulation_context_ack") {
                continue;
            }

            if (msg_type == "simulation_context_ack") {
                const std::string ack_id = msg_json.value("interview_id", "");
                if (!ack_id.empty() && ack_id != interview_id) {
                    std::cerr << "[MicroservicesManager] simulation_context_ack interview mismatch: "
                              << ack_id << " expected " << interview_id << std::endl;
                    continue;
                }
                complete(true);
                return;
            }

            if (msg_type == "error") {
                std::cerr << "[MicroservicesManager] STS simulation_context error: "
                          << msg_json.dump() << std::endl;
                complete(false);
                return;
            }
        }

        std::cerr << "[MicroservicesManager] simulation_context read timeout for "
                  << interview_id << std::endl;
        complete(false);
    } catch (const std::exception &e) {
        std::cerr << "[MicroservicesManager] simulation_context exception: " << e.what() << std::endl;
        complete(false);
    }
}

void talkup_network::MicroservicesManager::process_sts_job(
    const nlohmann::json &data,
    ResponseCallback callback,
    const std::weak_ptr<WsClientSession> &client_session)
{
    try {
        nlohmann::json chunk_val = get_chunks_val_from_data(data);
        std::shared_ptr<MicroserviceWs> ws;
        std::mutex *io_mutex = nullptr;
        std::shared_ptr<PendingWsRead> pending_read;
        if (!acquire_service_stream("sts", ws, io_mutex, pending_read)) {
            std::cerr << "[MicroservicesManager] STS connection not available" << std::endl;
            if (callback)
                callback(nlohmann::json{{"error", "STS connection not available"}});
            return;
        }

        std::unique_lock<std::mutex> io_lock(*io_mutex);
        // A turn_cancel queued before this job goes out before it.
        g_sts_outbox.flush(*ws);
        const uint64_t request_id = ++g_sts_request_id;
        std::string interview_id;
        if (data.contains("stream_id") && data["stream_id"].is_string())
            interview_id = data["stream_id"].get<std::string>();
        nlohmann::json audio_json = {{"services", {"STS"}}, {"type", "stream_chunk"}, {"request_id", request_id},
            {"timestamp", std::time(nullptr)}, {"data", {{"chunk", chunk_val}, {"eof", true}}}};
        if (!interview_id.empty())
            audio_json["interview_id"] = interview_id;
        // Names the answer, for a turn_cancel (#321).
        if (data.contains("turn_id") && data["turn_id"].is_string())
            audio_json["turn_id"] = data["turn_id"];
        ws->write(boost::asio::buffer(audio_json.dump()));
        std::cout << "[MicroservicesManager] Sent STS stream_chunk request_id=" << request_id << std::endl;

        const int timeout_ms = 300000;
        const auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(timeout_ms);

        while (std::chrono::steady_clock::now() < deadline) {
            const int remaining_ms = static_cast<int>(std::chrono::duration_cast<std::chrono::milliseconds>(
                deadline - std::chrono::steady_clock::now()).count());
            if (remaining_ms <= 0)
                break;

            nlohmann::json msg_json;
            if (!read_sts_json_message(*ws, pending_read, msg_json, std::min(remaining_ms, 30000)))
                continue;

            const std::string msg_type = msg_json.value("type", "");
            if (msg_type == "pong" || msg_type == "simulation_context_ack") {
                continue;
            }

            if (try_dispatch_sts_va_followup(msg_json)) {
                continue;
            }

            if (!msg_json.contains("request_id")) {
                std::cout << "[MicroservicesManager] Ignoring STS message without request_id type="
                          << msg_type << std::endl;
                continue;
            }

            const uint64_t response_id = msg_json.value("request_id", static_cast<uint64_t>(0));
            if (response_id != request_id) {
                if (try_dispatch_sts_va_followup(msg_json))
                    continue;
                std::cout << "[MicroservicesManager] Ignoring STS message for request_id="
                          << response_id << " (expected " << request_id << ")" << std::endl;
                continue;
            }

            std::cout << "[MicroservicesManager] Received STS message type=" << msg_type
                      << " request_id=" << request_id << std::endl;

            // The candidate's text, then the reply sentence by sentence
            // (sts_chunk), both before the sts_result: relay them and keep
            // waiting for the sts_result of the same request.
            if (msg_type == "transcription" || msg_type == "sts_chunk") {
                if (callback)
                    callback(msg_json);
                continue;
            }

            if (msg_type == "sts_result") {
                if (callback)
                    callback(msg_json);

                // A cancelled turn has no va_result (#321): free the stream
                // for the rest of the answer instead of waiting for one.
                if (msg_json.contains("cancelled") && msg_json["cancelled"].is_boolean()
                    && msg_json["cancelled"].get<bool>()) {
                    io_lock.unlock();
                    return;
                }

                const auto va_deadline = std::chrono::steady_clock::now()
                    + std::chrono::milliseconds(kStsVaFollowupMs);

                while (std::chrono::steady_clock::now() < va_deadline) {
                    const int va_remaining_ms = static_cast<int>(
                        std::chrono::duration_cast<std::chrono::milliseconds>(
                            va_deadline - std::chrono::steady_clock::now()).count());
                    if (va_remaining_ms <= 0)
                        break;

                    nlohmann::json followup_json;
                    if (!read_sts_json_message(
                            *ws, pending_read, followup_json, std::min(va_remaining_ms, 1000)))
                        continue;

                    const std::string followup_type = followup_json.value("type", "");
                    if (followup_type == "pong" || followup_type == "simulation_context_ack")
                        continue;

                    if (followup_type == "va_result" &&
                        followup_json.value("request_id", static_cast<uint64_t>(0)) == request_id) {
                        std::cout << "[MicroservicesManager] Received VA follow-up request_id="
                                  << request_id << std::endl;
                        if (callback)
                            callback(followup_json);
                        io_lock.unlock();
                        return;
                    }

                    if (try_dispatch_sts_va_followup(followup_json))
                        continue;

                    std::cout << "[MicroservicesManager] Ignoring unexpected STS follow-up type="
                              << followup_type << std::endl;
                }

                if (callback)
                    register_sts_va_followup(request_id, callback, client_session);
                io_lock.unlock();
                return;
            }

            io_lock.unlock();
            if (callback)
                callback(msg_json);
            return;
        }

        std::cerr << "[MicroservicesManager] Read timed out after " << timeout_ms << " ms" << std::endl;
        io_lock.unlock();
        if (callback)
            callback(nlohmann::json{{"type", "error"}, {"error", "Read timeout"}});
    } catch (const std::exception &e) {
        std::cerr << "[MicroservicesManager] Exception: " << e.what() << std::endl;
        // Not marked down here: that would refuse every user's next turn until
        // the idle tick. Beast fails the stream on any I/O error, so the next
        // job's acquire_service_stream sees it closed and reconnects; an error
        // that isn't the network leaves a working stream alone.
        if (callback)
            callback(nlohmann::json{{"type", "error"}, {"error", std::string("Exception: ") + e.what()}});
    }
}

void talkup_network::MicroservicesManager::process_session_start_job(
    const nlohmann::json &data,
    ResponseCallback callback,
    const std::weak_ptr<WsClientSession> &client_session)
{
    try {
        std::shared_ptr<MicroserviceWs> ws;
        std::mutex *io_mutex = nullptr;
        std::shared_ptr<PendingWsRead> pending_read;
        if (!acquire_service_stream("sts", ws, io_mutex, pending_read)) {
            std::cerr << "[MicroservicesManager] STS connection not available for session_start" << std::endl;
            if (callback)
                callback(nlohmann::json{{"error", "STS connection not available"}});
            return;
        }

        std::unique_lock<std::mutex> io_lock(*io_mutex);
        // A turn_cancel queued before this job goes out before it.
        g_sts_outbox.flush(*ws);
        const uint64_t request_id = ++g_sts_request_id;
        std::string interview_id;
        if (data.contains("stream_id") && data["stream_id"].is_string())
            interview_id = data["stream_id"].get<std::string>();
        if (data.contains("interview_id") && data["interview_id"].is_string())
            interview_id = data["interview_id"].get<std::string>();

        nlohmann::json start_json = {
            {"services", {"STS"}},
            {"type", "session_start"},
            {"request_id", request_id},
            {"timestamp", std::time(nullptr)},
            {"data", nlohmann::json::object()},
        };
        if (!interview_id.empty()) {
            start_json["interview_id"] = interview_id;
            start_json["stream_id"] = interview_id;
        }
        ws->write(boost::asio::buffer(start_json.dump()));
        std::cout << "[MicroservicesManager] Sent STS session_start request_id=" << request_id << std::endl;

        const int timeout_ms = 120000;
        const auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(timeout_ms);

        while (std::chrono::steady_clock::now() < deadline) {
            const int remaining_ms = static_cast<int>(std::chrono::duration_cast<std::chrono::milliseconds>(
                deadline - std::chrono::steady_clock::now()).count());
            if (remaining_ms <= 0)
                break;

            nlohmann::json msg_json;
            if (!read_sts_json_message(*ws, pending_read, msg_json, std::min(remaining_ms, 30000)))
                continue;

            const std::string msg_type = msg_json.value("type", "");
            if (msg_type == "pong" || msg_type == "simulation_context_ack")
                continue;

            if (try_dispatch_sts_va_followup(msg_json))
                continue;

            if (!msg_json.contains("request_id"))
                continue;

            const uint64_t response_id = msg_json.value("request_id", static_cast<uint64_t>(0));
            if (response_id != request_id) {
                if (try_dispatch_sts_va_followup(msg_json))
                    continue;
                continue;
            }

            // The greeting sentence by sentence: relay and keep waiting.
            if (msg_type == "sts_chunk") {
                if (callback)
                    callback(msg_json);
                continue;
            }

            if (msg_type == "sts_result") {
                if (callback)
                    callback(msg_json);
                io_lock.unlock();
                return;
            }

            io_lock.unlock();
            if (callback)
                callback(msg_json);
            return;
        }

        std::cerr << "[MicroservicesManager] session_start read timed out" << std::endl;
        io_lock.unlock();
        if (callback)
            callback(nlohmann::json{{"type", "error"}, {"error", "Read timeout"}});
    } catch (const std::exception &e) {
        std::cerr << "[MicroservicesManager] session_start exception: " << e.what() << std::endl;
        if (callback)
            callback(nlohmann::json{{"type", "error"}, {"error", std::string("Exception: ") + e.what()}});
    }
}

void talkup_network::MicroservicesManager::stop_service_worker(const std::string &service_name)
{
    std::thread worker_to_join;

    {
        std::lock_guard<std::mutex> lock(__ws_mutex);
        auto it = __ws_connections.find(service_name);
        if (it == __ws_connections.end()) return;
        auto &conn = it->second;

        if (!conn.worker_running && !conn.worker_thread.joinable()) return;
        {
            std::lock_guard<std::mutex> qlock(conn.queue_mutex);
            conn.worker_running = false;
        }
        conn.queue_cv.notify_all();
        // Move the thread out and join after releasing __ws_mutex: the worker
        // loop re-acquires __ws_mutex each iteration, so joining while holding
        // it would deadlock.
        worker_to_join = std::move(conn.worker_thread);
    }

    if (worker_to_join.joinable())
        worker_to_join.join();
}

void talkup_network::MicroservicesManager::shutdown()
{
    // Snapshot the service names under a brief lock, then release __ws_mutex:
    // stop_service_worker() re-locks __ws_mutex and joins the worker thread,
    // both of which would deadlock if we held the lock across this loop.
    std::vector<std::string> service_names;
    {
        std::lock_guard<std::mutex> lock(__ws_mutex);
        service_names.reserve(__ws_connections.size());
        for (const auto &[service_name, conn] : __ws_connections)
            service_names.push_back(service_name);
    }

    for (const auto &service_name : service_names) {
        stop_service_worker(service_name);

        // The worker is joined, so nobody else uses the stream. Close it
        // outside __ws_mutex, with a bounded close handshake.
        std::shared_ptr<MicroserviceWs> ws;
        std::shared_ptr<boost::asio::io_context> io_context;
        {
            std::lock_guard<std::mutex> lock(__ws_mutex);
            auto it = __ws_connections.find(service_name);
            if (it == __ws_connections.end())
                continue;
            auto &conn = it->second;
            ws = std::move(conn.ws);
            io_context = std::move(conn.io_context);
            conn.pending_read.reset();
            conn.is_connected = false;
        }
        close_service_stream(std::move(ws), std::move(io_context), true);
    }
}
