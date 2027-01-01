<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="200" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://coveralls.io/github/nestjs/nest?branch=master" target="_blank"><img src="https://coveralls.io/repos/github/nestjs/nest/badge.svg?branch=master#9" alt="Coverage" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Railway deployment

The backend part of our project (including our database) is deployed on Railway.

This way, we have access to automatic deployments that are fast and that we can monitor easily.

The main branch for example will be deployed to : https://talk-up-ai.up.railway.app everytime there is a new commit pushed on it.
Preview deployements will also be made whenever a Pull Request is created. For now it wont be linked with the frontend automatically but you will still be able to test your backend changes from the Pull Request.

To deploy a new environment for testing purposes you can use `railway environment create` with a name for your new environment and then use the command `railway up` to deploy your current changes to this new environment. Honestly its way easier to do all this on the dashboard online (`railway open` to access it)

First time users will have to login to their own railway account. For that, you can use the command `railway login`. If not already part of the talkup project, please ask @Tugduoff for access.

Later on we might adjust the deployements based on needs so keep in touch ^^

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Installation

```bash
$ npm install
```

## Running the app

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Test

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Private calendar link

`/v1/api/agenda/feed` creates, replaces and removes a user's private link; `/v1/api/calendar/<token>.ics` is the public iCalendar feed behind it.

- Its table, `agenda_feed`, is created by TypeORM `synchronize`, so only when `POSTGRES_SYNC=true`: without it these routes answer 500.
- The feed is limited to 600 reads per minute per client address, so `TRUST_PROXY` must be set behind a proxy: without it every reader shares the proxy's address and its limit.

## Shared notes

`/v1/api/notes/:id/share` creates, reads and stops the read-only link of a note; `/v1/api/shared-notes/<token>` is what the public page reads.

- Its table, `note_share`, is created by TypeORM `synchronize`, so only when `POSTGRES_SYNC=true`: without it these routes answer 500.
- Reading is limited to 60 per minute per client address: `TRUST_PROXY` must be set behind a proxy, as for the calendar link.

## AI model

The server calls one model to read a CV and a job offer, to write the preparation path, and for Tali (`src/common/utils/llm.ts`). The voice of the simulations is not concerned: it has its own settings, in `ai/`.

| Variable | Default | Purpose |
|----------|---------|---------|
| `MISTRAL_API_KEY` | none | When set, everything goes to Mistral, through its European address (`api.eu.mistral.ai`). |
| `MISTRAL_MODEL` | `mistral-large-4-0` | The model used with Mistral. It also describes the images joined to Tali's messages. |
| `GROQ_API_KEY` | none | Used when `MISTRAL_API_KEY` is not set. |
| `GROQ_MODEL` | `openai/gpt-oss-120b` | The model used with Groq. |
| `GROQ_VISION_MODEL` | none | With Groq only: the model that describes images (we use `qwen/qwen3.8-27b`). Without it, an image is read by OCR, its text only. |

In the Mistral console, turn off the use of the data for training (*Admin > Privacy*).

To go back to Groq, remove `MISTRAL_API_KEY`. Without any key, these features fail and the rest of the server works.

A preparation path takes about 30 seconds with Mistral Large 4, sometimes 50. One request is given up after 90 seconds and tried again once, so three minutes at worst. Creating an application with a CV attached makes two requests in a row, so six minutes at worst: a proxy in front of the server must allow for it.

## Tali (coaching assistant)

The `tali` module stores the conversations with Tali and streams its replies (`/v1/api/tali/...`).

- Its tables, `tali_conversation` and `tali_message`, are created by TypeORM `synchronize`, so only when `POSTGRES_SYNC=true`. Check that variable on production and on previews before deploying: without it the tables do not exist and every route answers 500.
- A conversation is deleted 30 days after its last activity, by a daily job (03:00, server time). Deleting an account deletes its conversations.
- `POST /tali/conversations` creates a conversation without a message. `GET /tali/conversations` leaves it out until its first message; `GET /tali/conversations/:id` returns it. The same daily job deletes the conversations still empty 24 hours after their creation.
- Its changes to the user's data are kept in `tali_action`, one row per change with its receipt, deleted with the reply and the conversation (the change itself stays). `POST /tali/actions/:id/confirm`, `/cancel` and `/undo` decide them. The daily job also marks the changes left pending for 24 hours as expired.
- `DELETE /tali/conversations/:id` deletes one conversation; `DELETE /tali/history` deletes the caller's whole history. `DELETE /tali/conversations` without an id does not exist, so a request that lost its id answers 404 and deletes nothing.

| Variable | Default | Purpose |
|----------|---------|---------|
| `TALI_CRON_ENABLED` | on, except in Railway PR previews (`RAILWAY_ENVIRONMENT_NAME` ending in `-pr-<n>`) | `true` or `false` forces the daily retention job on or off. |
| `TALI_DAILY_TOKEN_BUDGET` | `200000` | Tokens one user may spend per UTC day. Above it, messages answer 429 `tali.quota_exceeded`. |
| `TALI_WRITE_TOOLS_ENABLED` | off | `true` offers Tali its write tools: rename an application, change its status or interview day, create a note or add to one (done at once, undoable for 24 hours), add or move an agenda event (after the user confirms). Leave it off until the web shows the action receipts (#237). |

Replies also depend on variables that already exist:

- The model's (see [AI model](#ai-model)). Without a key, messages answer 503 `tali.unavailable`. Describing an image joined to a message (`POST /tali/attachments`) counts in `TALI_DAILY_TOKEN_BUDGET`; when it fails, the image is read by OCR, its text only.
- `REDIS_URL`. Redis holds the lock that allows one reply at a time per conversation (`tali:lock:<conversationId>`) and the daily token counter (`tali:tokens:<userId>:<YYYY-MM-DD>`). When it is down, messages answer 503: the model is not called without them.

Replies are streamed as server-sent events on a `POST` (`conversations/:id/messages` and `conversations/:id/regenerate`). A proxy in front of the server must not buffer them, and must tolerate a response that stays open for up to 90 seconds; the server sends `X-Accel-Buffering: no` and a comment every 15 seconds to that end. Check this on the production proxy.

These variables are listed in `.env.example`: set them there locally, and in the deployment environment, when you need a value other than the default.

## Open using Bruno

We created a collection for Bruno users to facilitate api tests.
This collection is available in the folder `talkup-backend-bruno`

In order to open this collection on Bruno, you have to click the tab `Collection`, then the button `Open Collection`, and select our collection folder.

This will open the sidebar the list of api requests available in our server.
You can then proceed to test each of them.

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://kamilmysliwiec.com)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](LICENSE).
