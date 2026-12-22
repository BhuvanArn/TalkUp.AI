/*
** Talkup Project, 2025
** TalkUp.AI
** File description:
** Reads one WebSocket data message from a microservice with a deadline.
*/

#include "WsTimedRead.hpp"

#include <boost/asio/io_context.hpp>
#include <chrono>

bool talkup_network::read_ws_message_for(
    MicroserviceWs &ws,
    const std::shared_ptr<PendingWsRead> &pending,
    std::string &out,
    int timeout_ms)
{
    if (!pending->active) {
        pending->active = true;
        pending->done = false;
        pending->ec = {};
        pending->buffer.clear();
        // The handler shares ownership: a reset connection drops its
        // PendingWsRead while the read may still be queued.
        ws.async_read(pending->buffer, [pending](boost::system::error_code ec, std::size_t) {
            pending->ec = ec;
            pending->done = true;
        });
    }

    if (!pending->done && timeout_ms > 0) {
        auto &io = static_cast<boost::asio::io_context &>(
            boost::asio::query(ws.get_executor(), boost::asio::execution::context));
        io.restart();
        io.run_for(std::chrono::milliseconds(timeout_ms));
    }

    if (!pending->done)
        return false;

    pending->active = false;
    if (pending->ec)
        throw boost::system::system_error(pending->ec);

    out = boost::beast::buffers_to_string(pending->buffer.data());
    pending->buffer.clear();
    return true;
}
