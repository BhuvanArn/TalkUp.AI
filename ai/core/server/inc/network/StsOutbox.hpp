/*
** Talkup Project, 2026
** TalkUp.AI
** File description:
** Messages for a microservice that cannot wait for the job in progress.
*/

#pragma once

#include <cstddef>
#include <mutex>
#include <string>
#include <vector>

#include "WsTimedRead.hpp"

namespace talkup_network {

// A job holds the connection's io_mutex until its reply has come, which can
// take as long as the reply (#321). A message that must reach the service
// during that wait (a turn_cancel) waits here instead, and the worker, the
// only thread that uses the stream (#317), writes it: between two reads of
// the job in progress, or as soon as it wakes when idle.
class StsOutbox {
public:
    // Past this many waiting messages, the oldest is dropped: a client can
    // send turn_cancel at will, and an old cancel is useless anyway.
    static constexpr std::size_t kMaxMessages = 64;

    // Thread-safe.
    void push(std::string message);

    // Writes every waiting message, oldest first, and returns how many. Call
    // with the stream owned (the connection's io_mutex), like any write. A
    // failed write throws and drops the messages not written yet.
    std::size_t flush(MicroserviceWs &ws);

    bool empty();

    // Drops every waiting message (the service is not connected).
    void clear();

private:
    std::mutex _mutex;
    std::vector<std::string> _messages;
};

} // namespace talkup_network
