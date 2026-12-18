#include <gtest/gtest.h>

#include <boost/asio/ip/tcp.hpp>
#include <boost/asio/write.hpp>
#include <boost/beast/core.hpp>
#include <boost/beast/websocket.hpp>
#include <chrono>
#include <functional>
#include <future>
#include <memory>
#include <string>
#include <thread>

#include "WsTimedRead.hpp"

namespace net = boost::asio;
namespace beast = boost::beast;
using tcp = net::ip::tcp;
using ServerWs = beast::websocket::stream<tcp::socket>;
using ClientWs = beast::websocket::stream<beast::tcp_stream>;
using namespace std::chrono_literals;

// One local WebSocket server that runs `script` on the accepted connection,
// and a client set up like MicroservicesManager::connect_to_service: its
// io_context is never run by another thread.
class WsTimedReadTest : public ::testing::Test {
protected:
    net::io_context server_io;
    tcp::acceptor acceptor{server_io, {net::ip::make_address("127.0.0.1"), 0}};
    std::thread server_thread;
    std::promise<void> release_server;

    net::io_context client_io;
    std::shared_ptr<ClientWs> client;
    std::shared_ptr<talkup_network::PendingWsRead> pending =
        std::make_shared<talkup_network::PendingWsRead>();

    void start(std::function<void(ServerWs &)> script)
    {
        auto release = release_server.get_future().share();
        server_thread = std::thread([this, script, release] {
            ServerWs ws{acceptor.accept()};
            ws.accept();
            try {
                script(ws);
            } catch (const boost::system::system_error &) {
                // TearDown closes the client: a script still reading ends here.
            }
            // Keep the connection open until the test is done reading.
            release.wait();
        });

        client = std::make_shared<ClientWs>(client_io);
        beast::get_lowest_layer(*client).connect(acceptor.local_endpoint());
        client->handshake("127.0.0.1", "/");
    }

    void TearDown() override
    {
        // A test that stopped early may leave the server blocked on a read.
        if (client) {
            beast::error_code ec;
            beast::get_lowest_layer(*client).socket().close(ec);
        }
        release_server.set_value();
        if (server_thread.joinable())
            server_thread.join();
    }

    // Runs the read on another thread so that a hang fails the test instead
    // of blocking the suite.
    bool read_within(int timeout_ms, std::string &out, std::chrono::milliseconds limit)
    {
        auto result = std::async(std::launch::async, [&] {
            return talkup_network::read_ws_message_for(*client, pending, out, timeout_ms);
        });
        if (result.wait_for(limit) != std::future_status::ready) {
            ADD_FAILURE() << "read_ws_message_for did not return within " << limit.count() << " ms";
            std::terminate();
        }
        return result.get();
    }
};

TEST_F(WsTimedReadTest, KeepaliveWithoutDataTimesOut)
{
    // #315: a ping arriving during the wait used to block the read for good.
    // The ping comes during the wait, apart from the handshake reply, so it
    // reaches the socket and not only Beast's buffer.
    start([](ServerWs &ws) {
        std::this_thread::sleep_for(100ms);
        ws.ping({});
    });

    std::string msg;
    const auto started = std::chrono::steady_clock::now();
    EXPECT_FALSE(read_within(500, msg, 3s));
    EXPECT_LT(std::chrono::steady_clock::now() - started, 1500ms);
}

TEST_F(WsTimedReadTest, ReadsMessageSentAfterKeepalive)
{
    start([](ServerWs &ws) {
        ws.ping({});
        std::this_thread::sleep_for(100ms);
        ws.write(net::buffer(std::string(R"({"type":"va_result"})")));
    });

    std::string msg;
    const auto started = std::chrono::steady_clock::now();
    EXPECT_TRUE(read_within(2000, msg, 5s));
    EXPECT_EQ(msg, R"({"type":"va_result"})");
    // The read returns with the message, not at its deadline.
    EXPECT_LT(std::chrono::steady_clock::now() - started, 1000ms);
}

TEST_F(WsTimedReadTest, ReadsMessagesAlreadyBuffered)
{
    // Both messages arrive together: the second is in Beast's buffer, not on
    // the socket, and must still be read at once.
    start([](ServerWs &ws) {
        ws.write(net::buffer(std::string("first")));
        ws.write(net::buffer(std::string("second")));
    });

    // Both frames are on the socket before the first read, so that one
    // socket read takes them both.
    std::this_thread::sleep_for(100ms);
    std::string msg;
    EXPECT_TRUE(read_within(2000, msg, 5s));
    EXPECT_EQ(msg, "first");
    EXPECT_TRUE(read_within(50, msg, 3s));
    EXPECT_EQ(msg, "second");
}

TEST_F(WsTimedReadTest, StreamStaysUsableAfterTimeout)
{
    // The STS case: the verbal-analysis wait times out with a keepalive in
    // it, the core sends the next chunk, and the reply must still come back.
    auto received = std::make_shared<std::promise<std::string>>();
    start([received](ServerWs &ws) {
        std::this_thread::sleep_for(100ms);
        ws.ping({});
        beast::flat_buffer buffer;
        ws.read(buffer);
        received->set_value(beast::buffers_to_string(buffer.data()));
        ws.write(net::buffer(std::string("reply")));
    });

    std::string msg;
    EXPECT_FALSE(read_within(500, msg, 3s));

    client->write(net::buffer(std::string("next chunk")));
    auto got = received->get_future();
    ASSERT_EQ(got.wait_for(3s), std::future_status::ready);
    EXPECT_EQ(got.get(), "next chunk");

    EXPECT_TRUE(read_within(2000, msg, 5s));
    EXPECT_EQ(msg, "reply");
}

TEST_F(WsTimedReadTest, ThrowsWhenServerCloses)
{
    start([](ServerWs &ws) { ws.close(beast::websocket::close_code::normal); });

    std::string msg;
    EXPECT_THROW(read_within(2000, msg, 5s), boost::system::system_error);
}

TEST_F(WsTimedReadTest, ReadsMessageSplitAcrossDeadline)
{
    // Half a frame before the deadline, the rest after: the read left pending
    // must return the whole message, not its tail.
    const std::string payload(200, 'x');
    start([payload](ServerWs &ws) {
        std::string frame{char(0x81), char(126), char(0), char(200)};
        frame += payload;
        net::write(ws.next_layer(), net::buffer(frame.data(), 50));
        std::this_thread::sleep_for(400ms);
        net::write(ws.next_layer(), net::buffer(frame.data() + 50, frame.size() - 50));
    });

    std::string msg;
    EXPECT_FALSE(read_within(200, msg, 3s));
    EXPECT_TRUE(read_within(2000, msg, 5s));
    EXPECT_EQ(msg, payload);
}

TEST_F(WsTimedReadTest, ClosesWithReadPending)
{
    // MicroservicesManager::shutdown closes the stream this way (async close,
    // run for at most 1 s) while a timed-out read may still be pending.
    auto server_ec = std::make_shared<std::promise<beast::error_code>>();
    start([server_ec](ServerWs &ws) {
        beast::flat_buffer buffer;
        beast::error_code ec;
        ws.read(buffer, ec);
        server_ec->set_value(ec);
    });

    std::string msg;
    EXPECT_FALSE(read_within(100, msg, 3s));

    bool closed = false;
    beast::error_code ec;
    client->async_close(beast::websocket::close_code::normal, [&](beast::error_code e) {
        ec = e;
        closed = true;
    });
    client_io.restart();
    client_io.run_for(1s);
    EXPECT_TRUE(closed);
    EXPECT_FALSE(ec) << ec.message();

    auto got = server_ec->get_future();
    ASSERT_EQ(got.wait_for(3s), std::future_status::ready);
    EXPECT_EQ(got.get(), beast::websocket::error::closed);
}
