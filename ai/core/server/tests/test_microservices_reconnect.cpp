#include <gtest/gtest.h>

#include <algorithm>
#include <atomic>
#include <boost/asio/ip/tcp.hpp>
#include <boost/beast/core.hpp>
#include <boost/beast/websocket.hpp>
#include <chrono>
#include <cstdio>
#include <fstream>
#include <functional>
#include <future>
#include <memory>
#include <mutex>
#include <nlohmann/json.hpp>
#include <string>
#include <sys/socket.h>
#include <thread>
#include <vector>

#include "MicroservicesManager.hpp"

namespace net = boost::asio;
namespace beast = boost::beast;
using tcp = net::ip::tcp;
using namespace std::chrono_literals;

namespace {

// A stand-in for the STS service on a fixed local port: answers the core's
// ping with a pong and every audio turn as cancelled (#321), records the type
// of every message and the interview of every session_end, and can be stopped and
// started again like a restarted container.
class FakeSts {
public:
    explicit FakeSts(unsigned short port) : port_(port) {}
    ~FakeSts() { stop(); }

    void start()
    {
        acceptor_ = std::make_unique<tcp::acceptor>(io_);
        tcp::endpoint endpoint{net::ip::make_address("127.0.0.1"), port_};
        acceptor_->open(endpoint.protocol());
        acceptor_->set_option(net::socket_base::reuse_address(true));
        acceptor_->bind(endpoint);
        acceptor_->listen();
        accept_thread_ = std::thread([this] { accept_loop(); });
    }

    // Drops every connection without a close handshake, like a crash.
    void stop()
    {
        if (!acceptor_)
            return;
        ::shutdown(acceptor_->native_handle(), SHUT_RDWR);
        accept_thread_.join();
        acceptor_.reset();

        std::vector<std::thread> sessions;
        {
            std::lock_guard<std::mutex> lock(mutex_);
            for (int fd : session_fds_)
                ::shutdown(fd, SHUT_RDWR);
            session_fds_.clear();
            sessions.swap(session_threads_);
        }
        for (auto &t : sessions)
            t.join();
    }

    int connections()
    {
        std::lock_guard<std::mutex> lock(mutex_);
        return connections_;
    }

    int count(const std::string &type)
    {
        std::lock_guard<std::mutex> lock(mutex_);
        int n = 0;
        for (const auto &t : received_)
            n += t == type;
        return n;
    }

    std::vector<std::string> ended_interviews()
    {
        std::lock_guard<std::mutex> lock(mutex_);
        return ended_;
    }

private:
    void accept_loop()
    {
        for (;;) {
            beast::error_code ec;
            tcp::socket socket{io_};
            acceptor_->accept(socket, ec);
            if (ec)
                return;
            std::lock_guard<std::mutex> lock(mutex_);
            ++connections_;
            session_fds_.push_back(socket.native_handle());
            session_threads_.emplace_back([this, s = std::move(socket)]() mutable {
                session(std::move(s));
            });
        }
    }

    void session(tcp::socket socket)
    {
        const int fd = socket.native_handle();
        beast::websocket::stream<tcp::socket> ws{std::move(socket)};
        try {
            ws.accept();
            for (;;) {
                beast::flat_buffer buffer;
                ws.read(buffer);
                const auto msg = nlohmann::json::parse(beast::buffers_to_string(buffer.data()));
                const std::string type = msg.value("type", "");
                {
                    std::lock_guard<std::mutex> lock(mutex_);
                    received_.push_back(type);
                    if (type == "session_end")
                        ended_.push_back(msg.value("interview_id", ""));
                }
                if (type == "ping")
                    ws.write(net::buffer(nlohmann::json{{"type", "pong"}}.dump()));
                if (type == "stream_chunk") {
                    ws.write(net::buffer(nlohmann::json{{"type", "sts_result"},
                        {"request_id", msg.value("request_id", 0)}, {"cancelled", true},
                        {"turn_id", msg.value("turn_id", "")}}.dump()));
                }
            }
        } catch (const std::exception &) {
            // Connection dropped by stop() or by the core.
        }
        // Forget the fd before ws closes it, so stop() can't shut down a
        // number the system has already reused.
        std::lock_guard<std::mutex> lock(mutex_);
        session_fds_.erase(std::remove(session_fds_.begin(), session_fds_.end(), fd), session_fds_.end());
    }

    unsigned short port_;
    net::io_context io_;
    std::unique_ptr<tcp::acceptor> acceptor_;
    std::thread accept_thread_;
    std::mutex mutex_;
    std::vector<int> session_fds_;
    std::vector<std::thread> session_threads_;
    std::vector<std::string> received_;
    std::vector<std::string> ended_;
    int connections_ = 0;
};

unsigned short free_port()
{
    net::io_context io;
    tcp::acceptor probe{io, {net::ip::make_address("127.0.0.1"), 0}};
    return probe.local_endpoint().port();
}

bool eventually(const std::function<bool()> &condition, std::chrono::milliseconds limit)
{
    const auto deadline = std::chrono::steady_clock::now() + limit;
    while (std::chrono::steady_clock::now() < deadline) {
        if (condition())
            return true;
        std::this_thread::sleep_for(50ms);
    }
    return condition();
}

// Runs a manager call on another thread so that a deadlock fails the test
// instead of blocking the suite.
void returns_within(const char *what, const std::function<void()> &call, std::chrono::milliseconds limit)
{
    auto result = std::async(std::launch::async, call);
    if (result.wait_for(limit) != std::future_status::ready) {
        ADD_FAILURE() << what << " did not return within " << limit.count() << " ms";
        std::terminate();
    }
    result.get();
}

// Stops the manager's workers even when an ASSERT returns early: a worker
// thread still joinable at exit would abort the whole test binary.
struct ManagerShutdown {
    ~ManagerShutdown() { talkup_network::MicroservicesManager::shutdown(); }
};

} // namespace

// #317. One scenario, because MicroservicesManager keeps its state in statics:
// the STS is down at startup, comes up, restarts, and a session ends while it
// is down. The worker's idle tick runs every 5 s, hence the long waits.
TEST(MicroservicesReconnectTest, RecoversTheStsConnectionByItself)
{
    const unsigned short port = free_port();
    const std::string services_path = "/tmp/talkup_test_services_" + std::to_string(port) + ".json";
    {
        std::ofstream file(services_path);
        file << nlohmann::json{{"sts", {{"Name", "STS"}, {"Ip", "127.0.0.1"},
            {"Port", std::to_string(port)}, {"RouteWs", "/ws"}}}}.dump();
    }
    talkup_network::MicroservicesManager::load_microservices_info(services_path);
    std::remove(services_path.c_str());

    ManagerShutdown manager_shutdown;
    FakeSts sts{port};

    // The STS isn't up when the core starts.
    returns_within("initialize_ws_service_connections",
        [] { talkup_network::MicroservicesManager::initialize_ws_service_connections(); }, 5s);

    // The worker connects on its own thread: let its first attempt fail.
    std::this_thread::sleep_for(1s);

    // Ending a session while the STS is down used to re-lock __ws_mutex.
    returns_within("send_session_end_to_sts while down",
        [] { talkup_network::MicroservicesManager::send_session_end_to_sts("interview-down"); }, 3s);
    // #321: a cancel while the STS is down is dropped, never sent late.
    returns_within("send_turn_cancel_to_sts while down",
        [] { talkup_network::MicroservicesManager::send_turn_cancel_to_sts("interview-down", "turn-down"); }, 3s);
    // Let that job fail before the STS is up: it is dropped, not delivered late.
    std::this_thread::sleep_for(1s);

    // The core connects once the STS is up, without a restart.
    sts.start();
    ASSERT_TRUE(eventually([&] { return sts.count("ping") >= 1; }, 15s))
        << "the core never connected to an STS that came up after it";

    returns_within("send_session_end_to_sts",
        [] { talkup_network::MicroservicesManager::send_session_end_to_sts("interview-1"); }, 3s);
    ASSERT_TRUE(eventually([&] { return sts.count("session_end") >= 1; }, 5s));

    // #321: an idle worker wakes for a turn_cancel instead of waiting for its
    // 5 s tick.
    returns_within("send_turn_cancel_to_sts",
        [] { talkup_network::MicroservicesManager::send_turn_cancel_to_sts("interview-1", "turn-1"); }, 3s);
    ASSERT_TRUE(eventually([&] { return sts.count("turn_cancel") >= 1; }, 500ms))
        << "the idle worker did not send the turn_cancel";

    // #321: a cancelled turn frees the stream at once, so the rest of the
    // answer leaves right away instead of after the 5 s wait for a va_result.
    std::atomic<int> cancelled_results{0};
    auto on_reply = [&cancelled_results](const nlohmann::json &msg) {
        if (msg.value("type", "") == "sts_result" && msg.value("cancelled", false))
            ++cancelled_results;
    };
    for (const char *turn : {"turn-a", "turn-b"}) {
        talkup_network::MicroservicesManager::send_to_sts_microservice(
            nlohmann::json{{"stream_id", "interview-1"}, {"turn_id", turn}, {"chunk", "AAAA"}},
            on_reply, nullptr);
    }
    ASSERT_TRUE(eventually([&] { return cancelled_results.load() >= 2; }, 2s))
        << "the second turn waited behind the first one's va_result";

    // The STS restarts: the core notices and reconnects.
    sts.stop();
    std::this_thread::sleep_for(6s);
    returns_within("send_session_end_to_sts during the outage",
        [] { talkup_network::MicroservicesManager::send_session_end_to_sts("interview-down-2"); }, 3s);
    // Let that job fail before the STS is back: it is dropped, not delivered late.
    std::this_thread::sleep_for(1s);
    sts.start();
    ASSERT_TRUE(eventually([&] { return sts.connections() >= 2; }, 15s))
        << "the core never reconnected after the STS restarted";

    returns_within("send_session_end_to_sts after the restart",
        [] { talkup_network::MicroservicesManager::send_session_end_to_sts("interview-2"); }, 3s);
    ASSERT_TRUE(eventually([&] { return sts.count("session_end") >= 2; }, 5s));

    // Exactly the two sessions that ended while the STS was up: the ones
    // ended during an outage are dropped, never delivered late.
    std::this_thread::sleep_for(1s);
    EXPECT_EQ(sts.ended_interviews(), (std::vector<std::string>{"interview-1", "interview-2"}));
    EXPECT_EQ(sts.count("turn_cancel"), 1);
    EXPECT_EQ(sts.count("stream_chunk"), 2);

    returns_within("shutdown", [] { talkup_network::MicroservicesManager::shutdown(); }, 10s);
}
