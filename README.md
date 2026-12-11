# RedisLite

RedisLite is a lightweight, Redis-inspired in-memory key-value server built using Node.js.

It communicates over TCP and implements a simplified version of the Redis Serialization Protocol (RESP).

## Features

- TCP server using Node.js
- Custom RESP parser
- In-memory key-value storage using JavaScript Map
- Multiple client connections
- Commands:
  - PING
  - SET
  - GET
  - DEL
  - EXISTS
  - INCR
  - DECR
  - EXPIRE
  - TTL
  - MSET
  - MGET
  - FLUSHDB
  - KEYS *
- Automatic expiration of keys

## Technologies

- Node.js
- JavaScript
- TCP sockets
- RESP protocol

## Running the server

```bash
node server.js
```

The server listens on port `1234`.

## Project Status

RedisLite is a learning project designed to understand TCP networking, protocol parsing, and in-memory data storage.
