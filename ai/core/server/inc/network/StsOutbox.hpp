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
// during that wait (a turn_cancel) waits here instead, and whoever owns the
// stream writes it: the job between two reads, or the sender itself when the
// stream is free.
class StsOutbox {
public:
    // Thread-safe.
    void push(std::string message);

    // Writes every waiting message, oldest first, and returns how many. Call
    // with the stream owned (the connection's io_mutex), like any write. A
    // failed write throws and drops the messages not written yet.
    std::size_t flush(MicroserviceWs &ws);

    bool empty();

private:
    std::mutex _mutex;
    std::vector<std::string> _messages;
};

} // namespace talkup_network
