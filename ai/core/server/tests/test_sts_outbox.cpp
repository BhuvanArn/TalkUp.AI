#include <gtest/gtest.h>

#include <boost/asio/ip/tcp.hpp>
#include <boost/beast/core.hpp>
#include <boost/beast/websocket.hpp>
#include <chrono>
#include <future>
#include <memory>
#include <string>
#include <thread>
#include <vector>

#include "StsOutbox.hpp"
#include "WsTimedRead.hpp"

namespace net = boost::asio;
namespace beast = boost::beast;
using tcp = net::ip::tcp;
using ServerWs = beast::websocket::stream<tcp::socket>;
using ClientWs = beast::websocket::stream<beast::tcp_stream>;
using namespace std::chrono_literals;

// A local server that reads `expected` messages, then answers "reply", and a
// client set up like MicroservicesManager::connect_to_service.
class StsOutboxTest : public ::testing::Test {
protected:
    net::io_context server_io;
    tcp::acceptor acceptor{server_io, {net::ip::make_address("127.0.0.1"), 0}};
    std::thread server_thread;
    std::promise<std::vector<std::string>> received;
    std::promise<void> release_server;

    net::io_context client_io;
    std::shared_ptr<ClientWs> client;
    std::shared_ptr<talkup_network::PendingWsRead> pending =
        std::make_shared<talkup_network::PendingWsRead>();
    talkup_network::StsOutbox outbox;

    void start(std::size_t expected, std::chrono::milliseconds reply_after = 0ms)
    {
        auto release = release_server.get_future().share();
        server_thread = std::thread([this, expected, reply_after, release] {
            ServerWs ws{acceptor.accept()};
            ws.accept();
            std::vector<std::string> messages;
            try {
                for (std::size_t i = 0; i < expected; ++i) {
                    beast::flat_buffer buffer;
                    ws.read(buffer);
                    messages.push_back(beast::buffers_to_string(buffer.data()));
                }
                received.set_value(messages);
                std::this_thread::sleep_for(reply_after);
                ws.write(net::buffer(std::string("reply")));
            } catch (const boost::system::system_error &) {
                received.set_value(messages);
            }
            release.wait();
        });

        client = std::make_shared<ClientWs>(client_io);
        beast::get_lowest_layer(*client).connect(acceptor.local_endpoint());
        client->handshake("127.0.0.1", "/");
    }

    std::vector<std::string> server_got()
    {
        auto got = received.get_future();
        if (got.wait_for(3s) != std::future_status::ready) {
            ADD_FAILURE() << "the server did not get the messages";
            return {};
        }
        return got.get();
    }

    void TearDown() override
    {
        if (client) {
            beast::error_code ec;
            beast::get_lowest_layer(*client).socket().close(ec);
        }
        release_server.set_value();
        if (server_thread.joinable())
            server_thread.join();
    }
};

TEST_F(StsOutboxTest, WritesWaitingMessagesOldestFirst)
{
    start(2);
    outbox.push("first");
    outbox.push("second");

    EXPECT_FALSE(outbox.empty());
    EXPECT_EQ(outbox.flush(*client), 2u);
    EXPECT_TRUE(outbox.empty());
    EXPECT_EQ(server_got(), (std::vector<std::string>{"first", "second"}));
}

TEST_F(StsOutboxTest, NothingWaitingWritesNothing)
{
    start(1);

    EXPECT_EQ(outbox.flush(*client), 0u);
    client->write(net::buffer(std::string("job")));
    EXPECT_EQ(server_got(), (std::vector<std::string>{"job"}));
}

TEST_F(StsOutboxTest, GoesOutWhileTheJobWaitsForItsReply)
{
    // #321: the job's read is left pending when its slice ends; the cancel is
    // written then, and the job's reply still arrives on the same stream.
    start(2, 300ms);
    client->write(net::buffer(std::string("stream_chunk")));

    std::string msg;
    EXPECT_FALSE(talkup_network::read_ws_message_for(*client, pending, msg, 100));

    outbox.push("turn_cancel");
    EXPECT_EQ(outbox.flush(*client), 1u);
    EXPECT_EQ(server_got(), (std::vector<std::string>{"stream_chunk", "turn_cancel"}));

    EXPECT_TRUE(talkup_network::read_ws_message_for(*client, pending, msg, 2000));
    EXPECT_EQ(msg, "reply");
}

TEST_F(StsOutboxTest, DropsTheOldestPastTheCap)
{
    // A client can send turn_cancel at will: the outbox stays bounded.
    const std::size_t cap = talkup_network::StsOutbox::kMaxMessages;
    start(cap);
    for (std::size_t i = 0; i <= cap; ++i)
        outbox.push(std::to_string(i));

    EXPECT_EQ(outbox.flush(*client), cap);
    const auto got = server_got();
    ASSERT_EQ(got.size(), cap);
    EXPECT_EQ(got.front(), "1");
    EXPECT_EQ(got.back(), std::to_string(cap));
}

TEST_F(StsOutboxTest, ClearDropsWaitingMessages)
{
    start(1);
    outbox.push("stale");
    outbox.clear();

    EXPECT_TRUE(outbox.empty());
    EXPECT_EQ(outbox.flush(*client), 0u);
    client->write(net::buffer(std::string("job")));
    EXPECT_EQ(server_got(), (std::vector<std::string>{"job"}));
}
