/*
** Talkup Project, 2025
** TalkUp.AI
** File description:
** Implementation of the WsManager class
*/

#include <nlohmann/json.hpp>
#include <chrono>
#include <sstream>

#include "ExceptionManager.hpp"
#include "WebsocketManager.hpp"
#include "WsClientSession.hpp"

talkup_network::WsManager::WsManager()
{
    _type_handlers["ping"] = [this](const nlohmann::json& json,
        crow::websocket::connection& conn, std::shared_ptr<MicroservicesManager>) {
            handle_ping(json, conn);
        };
    _type_handlers["stream_chunk"] = [this](const nlohmann::json& json,
        crow::websocket::connection& conn, std::shared_ptr<MicroservicesManager> microservices_manager) {
            handle_stream_chunk(json, conn, microservices_manager);
        };
    _type_handlers["simulation_context"] = [this](const nlohmann::json& json,
        crow::websocket::connection& conn, std::shared_ptr<MicroservicesManager> microservices_manager) {
            handle_simulation_context(json, conn, microservices_manager);
        };
    _type_handlers["session_end"] = [this](const nlohmann::json& json,
        crow::websocket::connection& conn, std::shared_ptr<MicroservicesManager> microservices_manager) {
            handle_session_end(json, conn, microservices_manager);
        };
    _type_handlers["turn_cancel"] = [this](const nlohmann::json& json,
        crow::websocket::connection& conn, std::shared_ptr<MicroservicesManager> microservices_manager) {
            handle_turn_cancel(json, conn, microservices_manager);
        };
    _type_handlers["session_start"] = [this](const nlohmann::json& json,
        crow::websocket::connection& conn, std::shared_ptr<MicroservicesManager> microservices_manager) {
            handle_session_start(json, conn, microservices_manager);
        };
}

void talkup_network::WsManager::connection_type_manager(nlohmann::json &json, crow::websocket::connection &conn,
    std::shared_ptr<MicroservicesManager> microservices_manager)
{
    try {
        std::string type = json["type"].get<std::string>();
        auto it = _type_handlers.find(type);

        if (it != _type_handlers.end()) {
            it->second(json, conn, microservices_manager);
        } else {
            nlohmann::json err;
            err["type"] = "error";
            err["timestamp"] = std::chrono::duration_cast<std::chrono::seconds>(
                std::chrono::system_clock::now().time_since_epoch()).count();
            err["data"] = { {"message", "unknown type: " + type} };
            conn.send_text(err.dump());
        }
    } catch (const std::exception &e) {
        nlohmann::json err;
        err["type"] = "error";
        err["timestamp"] = std::chrono::duration_cast<std::chrono::seconds>(
            std::chrono::system_clock::now().time_since_epoch()).count();
        err["data"] = { {"message", e.what()} };
        conn.send_text(err.dump());
    }
}

void talkup_network::WsManager::handle_ping(const nlohmann::json& json, crow::websocket::connection& conn)
{
    nlohmann::json pong;

    pong["type"] = "pong";
    pong["timestamp"] = std::chrono::duration_cast<std::chrono::seconds>(
        std::chrono::system_clock::now().time_since_epoch()).count();
    if (json.contains("key")) pong["key"] = json["key"];
    if (json.contains("data")) pong["data"] = json["data"];
    conn.send_text(pong.dump());
}

void talkup_network::WsManager::handle_stream_chunk(const nlohmann::json& json, crow::websocket::connection& conn,
    std::shared_ptr<MicroservicesManager> microservices_manager)
{
    std::string key = json["key"].get<std::string>();
    std::string stream_id = json["stream_id"].get<std::string>();
    std::string format = json["format"].get<std::string>();
    int64_t timestamp = json["timestamp"].get<int64_t>();

    if (json["format"] == "audio") {
        if (!microservices_manager) {
            conn.send_text(set_respond_json_format({
                .type = "error",
                .key = json.value("key", ""),
                .stream_id = json.value("stream_id", ""),
                .format = "text",
                .timestamp = std::chrono::duration_cast<std::chrono::seconds>(
                    std::chrono::system_clock::now().time_since_epoch()).count(),
                .data = "microservices manager unavailable"
            }).dump());
            return;
        }

        std::string key = json["key"].get<std::string>();
        std::string stream_id = json["stream_id"].get<std::string>();
        std::string format = json["format"].get<std::string>();
        int64_t timestamp = json["timestamp"].get<int64_t>();

        conn.send_text(set_respond_json_format({
            .type = "acknowledge",
            .key = key,
            .stream_id = stream_id,
            .format = format,
            .timestamp = timestamp,
            .data = "audio chunk received"
        }).dump());
        auto client_session = WsClientSession::bind(conn);
        microservices_manager->send_to_sts_microservice(json,
            [this, client_session, key, stream_id](const nlohmann::json& sts_resp) {
                if (!client_session->is_open())
                    return;

                const std::string sts_type = sts_resp.value("type", "");
                if (sts_resp.contains("error") || sts_type == "error" || sts_type == "warning") {
                    client_session->send_text(set_respond_json_format({
                        .type = "error",
                        .key = key,
                        .stream_id = stream_id,
                        .format = "text",
                        .timestamp = std::chrono::duration_cast<std::chrono::seconds>(
                            std::chrono::system_clock::now().time_since_epoch()).count(),
                        .data = sts_resp.dump()
                    }).dump());
                    return;
                }

                // Not the final answer: relayed now, the sts_result that
                // follows carries the same texts.
                if (sts_type == "transcription" || sts_type == "sts_chunk") {
                    client_session->send_text(set_respond_json_format({
                        .type = sts_type,
                        .key = key,
                        .stream_id = stream_id,
                        .format = sts_type == "sts_chunk" ? "audio" : "text",
                        .timestamp = std::chrono::duration_cast<std::chrono::seconds>(
                            std::chrono::system_clock::now().time_since_epoch()).count(),
                        .data = sts_resp.dump()
                    }).dump());
                    return;
                }

                if (sts_type == "va_result") {
                    nlohmann::json data_field = sts_resp.contains("data") ? sts_resp["data"] : sts_resp;
                    std::string data_str;
                    if (data_field.is_string())
                        data_str = data_field.get<std::string>();
                    else
                        data_str = data_field.dump();

                    client_session->send_text(set_respond_json_format({
                        .type = "va_result",
                        .key = key,
                        .stream_id = stream_id,
                        .format = "text",
                        .timestamp = std::chrono::duration_cast<std::chrono::seconds>(
                            std::chrono::system_clock::now().time_since_epoch()).count(),
                        .data = data_str
                    }).dump());
                    return;
                }

                client_session->send_text(set_respond_json_format({
                    .type = "sts_result",
                    .key = key,
                    .stream_id = stream_id,
                    .format = "audio",
                    .timestamp = std::chrono::duration_cast<std::chrono::seconds>(
                        std::chrono::system_clock::now().time_since_epoch()).count(),
                    .data = sts_resp.dump()
                }).dump());
            },
            client_session);
    }
}

void talkup_network::WsManager::handle_simulation_context(const nlohmann::json& json,
    crow::websocket::connection& conn, std::shared_ptr<MicroservicesManager> microservices_manager)
{
    const std::string stream_id = json.value("stream_id", "");
    const std::string key = json.value("key", "");
    const int64_t timestamp = json.value("timestamp", static_cast<int64_t>(
        std::chrono::duration_cast<std::chrono::seconds>(
            std::chrono::system_clock::now().time_since_epoch()).count()));

    if (stream_id.empty()) {
        conn.send_text(set_respond_json_format({
            .type = "error",
            .key = key,
            .stream_id = "",
            .format = "text",
            .timestamp = timestamp,
            .data = "simulation_context requires stream_id"
        }).dump());
        return;
    }

    if (!json.contains("data") || !json["data"].is_object()) {
        conn.send_text(set_respond_json_format({
            .type = "error",
            .key = key,
            .stream_id = stream_id,
            .format = "text",
            .timestamp = timestamp,
            .data = "simulation_context requires data object"
        }).dump());
        return;
    }

    if (!microservices_manager) {
        conn.send_text(set_respond_json_format({
            .type = "error",
            .key = key,
            .stream_id = stream_id,
            .format = "text",
            .timestamp = timestamp,
            .data = "microservices manager unavailable"
        }).dump());
        return;
    }

    const bool ok = MicroservicesManager::send_simulation_context_to_sts(
        stream_id, json["data"]);

    if (!ok) {
        conn.send_text(set_respond_json_format({
            .type = "error",
            .key = key,
            .stream_id = stream_id,
            .format = "text",
            .timestamp = timestamp,
            .data = "failed to register simulation context on STS"
        }).dump());
        return;
    }

    conn.send_text(set_respond_json_format({
        .type = "simulation_context_ack",
        .key = key,
        .stream_id = stream_id,
        .format = "text",
        .timestamp = timestamp,
        .data = "simulation context registered"
    }).dump());
}

void talkup_network::WsManager::handle_session_start(const nlohmann::json& json,
    crow::websocket::connection& conn, std::shared_ptr<MicroservicesManager> microservices_manager)
{
    const std::string key = json.value("key", "");
    const int64_t timestamp = json.value("timestamp", static_cast<int64_t>(
        std::chrono::duration_cast<std::chrono::seconds>(
            std::chrono::system_clock::now().time_since_epoch()).count()));

    std::string interview_id = json.value("stream_id", "");
    if (json.contains("interview_id") && json["interview_id"].is_string())
        interview_id = json["interview_id"].get<std::string>();

    if (interview_id.empty()) {
        conn.send_text(set_respond_json_format({
            .type = "error",
            .key = key,
            .stream_id = "",
            .format = "text",
            .timestamp = timestamp,
            .data = "session_start requires stream_id or interview_id"
        }).dump());
        return;
    }

    if (!microservices_manager) {
        conn.send_text(set_respond_json_format({
            .type = "error",
            .key = key,
            .stream_id = interview_id,
            .format = "text",
            .timestamp = timestamp,
            .data = "microservices manager unavailable"
        }).dump());
        return;
    }

    auto client_session = WsClientSession::bind(conn);
    microservices_manager->send_session_start_to_sts(json,
        [this, client_session, key, interview_id](const nlohmann::json& sts_resp) {
            if (!client_session->is_open())
                return;

            const std::string sts_type = sts_resp.value("type", "");
            if (sts_resp.contains("error") || sts_type == "error" || sts_type == "warning") {
                client_session->send_text(set_respond_json_format({
                    .type = "error",
                    .key = key,
                    .stream_id = interview_id,
                    .format = "text",
                    .timestamp = std::chrono::duration_cast<std::chrono::seconds>(
                        std::chrono::system_clock::now().time_since_epoch()).count(),
                    .data = sts_resp.dump()
                }).dump());
                return;
            }

            // A sentence of the greeting, or the sts_result that ends it.
            client_session->send_text(set_respond_json_format({
                .type = sts_type == "sts_chunk" ? "sts_chunk" : "sts_result",
                .key = key,
                .stream_id = interview_id,
                .format = "audio",
                .timestamp = std::chrono::duration_cast<std::chrono::seconds>(
                    std::chrono::system_clock::now().time_since_epoch()).count(),
                .data = sts_resp.dump()
            }).dump());
        },
        client_session);
}

void talkup_network::WsManager::handle_session_end(const nlohmann::json& json,
    crow::websocket::connection& conn, std::shared_ptr<MicroservicesManager> microservices_manager)
{
    const std::string key = json.value("key", "");
    const int64_t timestamp = json.value("timestamp", static_cast<int64_t>(
        std::chrono::duration_cast<std::chrono::seconds>(
            std::chrono::system_clock::now().time_since_epoch()).count()));

    std::string interview_id = json.value("stream_id", "");
    if (json.contains("interview_id") && json["interview_id"].is_string())
        interview_id = json["interview_id"].get<std::string>();

    if (interview_id.empty()) {
        conn.send_text(set_respond_json_format({
            .type = "error",
            .key = key,
            .stream_id = "",
            .format = "text",
            .timestamp = timestamp,
            .data = "session_end requires stream_id or interview_id"
        }).dump());
        return;
    }

    if (microservices_manager)
        microservices_manager->send_session_end_to_sts(interview_id);

    conn.send_text(set_respond_json_format({
        .type = "session_end_ack",
        .key = key,
        .stream_id = interview_id,
        .format = "text",
        .timestamp = timestamp,
        .data = "session ended"
    }).dump());
}

void talkup_network::WsManager::handle_turn_cancel(const nlohmann::json& json,
    crow::websocket::connection&, std::shared_ptr<MicroservicesManager> microservices_manager)
{
    // No reply: the turn's own sts_result says whether it was cancelled.
    std::string interview_id = json.value("stream_id", "");
    if (json.contains("interview_id") && json["interview_id"].is_string())
        interview_id = json["interview_id"].get<std::string>();
    std::string turn_id;
    if (json.contains("turn_id") && json["turn_id"].is_string())
        turn_id = json["turn_id"].get<std::string>();

    // Turn ids are UUIDs: anything this long is not one of ours (#321).
    constexpr std::size_t kMaxIdLength = 128;
    if (interview_id.size() > kMaxIdLength || turn_id.size() > kMaxIdLength)
        return;
    if (microservices_manager && !interview_id.empty() && !turn_id.empty())
        microservices_manager->send_turn_cancel_to_sts(interview_id, turn_id);
}

nlohmann::json talkup_network::WsManager::set_respond_json_format(const WebSocketConnectionInfo& info) const
{
    nlohmann::json json;

    json["type"] = info.type;
    json["key"] = info.key;
    json["stream_id"] = info.stream_id;
    json["format"] = info.format;
    json["timestamp"] = info.timestamp;
    json["data"] = info.data;
    return json;
}
