/*
** Talkup Project, 2025
** TalkUp.AI
** File description:
** Reads one WebSocket data message from a microservice with a deadline.
*/

#pragma once

#include <boost/asio/io_context.hpp>
#include <boost/beast/core.hpp>
#include <boost/beast/websocket.hpp>
#include <chrono>
#include <memory>
#include <mutex>
#include <string>
#include <unordered_map>

namespace talkup_network {

using MicroserviceWs = boost::beast::websocket::stream<boost::beast::tcp_stream>;

namespace detail {

// A read that outlived its caller's deadline. It stays pending and the next
// read on the same stream picks it up.
struct PendingWsRead {
    std::weak_ptr<MicroserviceWs> owner;
    boost::beast::flat_buffer buffer;
    bool active = false;
    bool done = false;
    boost::system::error_code ec;
};

inline std::shared_ptr<PendingWsRead> pending_read_for(const std::shared_ptr<MicroserviceWs> &ws)
{
    static std::mutex mutex;
    static std::unordered_map<const MicroserviceWs *, std::shared_ptr<PendingWsRead>> reads;

    std::lock_guard<std::mutex> lock(mutex);
    for (auto it = reads.begin(); it != reads.end();) {
        if (it->second->owner.expired())
            it = reads.erase(it);
        else
            ++it;
    }
    auto &slot = reads[ws.get()];
    if (!slot) {
        slot = std::make_shared<PendingWsRead>();
        slot->owner = ws;
    }
    return slot;
}

} // namespace detail

// Reads one data message, waiting at most timeout_ms. Returns false on timeout,
// throws on a socket or protocol error.
//
// A blocking ws.read() after poll() can't keep the deadline: a keepalive ping
// wakes poll(), read() answers it and then waits for a data message that may
// never come (#315). poll() can also miss a message Beast has already buffered.
//
// So the read runs asynchronously on the stream's own io_context, on the
// calling thread. Beast 1.74 fails the stream when a read is cancelled, so at
// the deadline the read is left pending, not cancelled: the next call on the
// same stream resumes it, and a message never arrives cut in two.
//
// The io_context must not be run by any other thread, and the caller must own
// the stream (the connection's io_mutex) for the whole call.
inline bool read_ws_message_for(
    const std::shared_ptr<MicroserviceWs> &ws,
    std::string &out,
    int timeout_ms)
{
    auto pending = detail::pending_read_for(ws);

    if (!pending->active) {
        pending->active = true;
        pending->done = false;
        pending->ec = {};
        pending->buffer.clear();
        ws->async_read(pending->buffer, [pending](boost::system::error_code ec, std::size_t) {
            pending->ec = ec;
            pending->done = true;
        });
    }

    if (!pending->done && timeout_ms > 0) {
        auto &io = static_cast<boost::asio::io_context &>(
            boost::asio::query(ws->get_executor(), boost::asio::execution::context));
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

} // namespace talkup_network
