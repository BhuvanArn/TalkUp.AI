/*
** Talkup Project, 2025
** TalkUp.AI
** File description:
** Reads one WebSocket data message from a microservice with a deadline.
*/

#pragma once

#include <boost/beast/core.hpp>
#include <boost/beast/websocket.hpp>
#include <memory>
#include <string>

namespace talkup_network {

using MicroserviceWs = boost::beast::websocket::stream<boost::beast::tcp_stream>;

// A read that outlived its caller's deadline. It belongs to one stream: the
// next read on that stream picks it up. Reset it whenever the stream is.
struct PendingWsRead {
    boost::beast::flat_buffer buffer;
    bool active = false;
    bool done = false;
    boost::system::error_code ec;
};

// Reads one data message, waiting at most timeout_ms. Returns false on timeout,
// throws on a socket or protocol error.
//
// A blocking ws.read() after poll() can't keep the deadline: a keepalive ping
// wakes poll(), read() answers it and then waits for a data message that may
// never come (#315). poll() can also miss a message Beast has already buffered.
//
// So the read runs asynchronously on the stream's own io_context, on the
// calling thread. Beast 1.74 fails the stream when a read is cancelled, so at
// the deadline the read is left pending in `pending`, not cancelled: the next
// call with the same stream and `pending` resumes it, and a message is never
// split between two reads.
//
// The io_context must not be run by any other thread, and the caller must own
// the stream (the connection's io_mutex) for the whole call.
bool read_ws_message_for(
    MicroserviceWs &ws,
    const std::shared_ptr<PendingWsRead> &pending,
    std::string &out,
    int timeout_ms);

} // namespace talkup_network
