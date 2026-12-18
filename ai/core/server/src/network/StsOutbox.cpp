/*
** Talkup Project, 2026
** TalkUp.AI
** File description:
** Messages for a microservice that cannot wait for the job in progress.
*/

#include "StsOutbox.hpp"

#include <boost/asio/buffer.hpp>
#include <utility>

void talkup_network::StsOutbox::push(std::string message)
{
    std::lock_guard<std::mutex> lock(_mutex);
    if (_messages.size() >= kMaxMessages)
        _messages.erase(_messages.begin());
    _messages.push_back(std::move(message));
}

std::size_t talkup_network::StsOutbox::flush(MicroserviceWs &ws)
{
    std::vector<std::string> messages;
    {
        std::lock_guard<std::mutex> lock(_mutex);
        messages.swap(_messages);
    }
    for (const auto &message : messages)
        ws.write(boost::asio::buffer(message));
    return messages.size();
}

bool talkup_network::StsOutbox::empty()
{
    std::lock_guard<std::mutex> lock(_mutex);
    return _messages.empty();
}

void talkup_network::StsOutbox::clear()
{
    std::lock_guard<std::mutex> lock(_mutex);
    _messages.clear();
}
