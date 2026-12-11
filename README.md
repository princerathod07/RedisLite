# RedisLite

RedisLite is a lightweight, Redis-inspired in-memory key-value server built using Node.js.

It communicates over TCP and implements a simplified version of the Redis Serialization Protocol (RESP).

## Features

- TCP server using Node.js (`net`)
- Custom RESP parser with chunked buffer reassembly and command pipelining
- In-memory key-value storage using JavaScript `Map`
- Multiple client connections with graceful `SIGINT`/`SIGTERM` shutdown
- Commands:
  - `PING`
  - `SET`
  - `GET`
  - `DEL`
  - `EXISTS`
  - `INCR`
  - `DECR`
  - `EXPIRE`
  - `TTL`
  - `MSET`
  - `MGET`
  - `FLUSHDB`
  - `KEYS *`
- Dual lazy and periodic active key expiration

## Technologies

- Node.js
- JavaScript
- TCP sockets
- RESP protocol

## Running the server

```bash
node index.js
```

The server listens on port `1234`. You can connect using `redis-cli`:

```bash
redis-cli -p 1234
```

## Demo & Screenshots

### Server Startup & Client Connection
![Server startup and redis-cli connection](./assets/first.png)

### Commands, Error Handling & TTL Expiration
![RedisLite commands and TTL expiration demo](./assets/second.png)

### Full Server Logs & Client Session
![Server logs alongside completed redis-cli session](./assets/third.png)

## Project Status

RedisLite is a learning project designed to understand TCP networking, protocol parsing, and in-memory data storage.