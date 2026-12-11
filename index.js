const net = require("net"); // built-in NodeJS

const clients = new Set();
const store = new Map();
const expiry = new Map();


function removeIfExpired(key) {
    const expiresAt = expiry.get(key);
    if (expiresAt === undefined) return false;

    if (Date.now() >= expiresAt) {
        store.delete(key);
        expiry.delete(key);
        return true;
    }
    return false;
}

function cleanupExpiredKeys() {
    const now = Date.now();
    for (const [key, expiresAt] of expiry) {
        if (now >= expiresAt) {
            store.delete(key);
            expiry.delete(key);
        }
    }
}

function readLine(buffer, start) {
    const end = buffer.indexOf("\r\n", start);
    if (end === -1) return null;
    return {
        value: buffer.toString("utf8", start, end),
        nextIndex: end + 2
    };
}

function parseRESP(buffer) {
    let index = 0;
    const arrayHeader = readLine(buffer, index);
    if (!arrayHeader) return null;
    if (!arrayHeader.value.startsWith("*")) throw new Error("Expected RESP array");

    const arrayLength = Number(arrayHeader.value.slice(1));
    if (!Number.isInteger(arrayLength) || arrayLength < 1) throw new Error("Invalid array length");

    index = arrayHeader.nextIndex;
    const result = [];

    for (let i = 0; i < arrayLength; i++) {
        const bulkHeader = readLine(buffer, index);
        if (!bulkHeader) return null;
        if (!bulkHeader.value.startsWith("$")) throw new Error("Expected bulk string");

        const bulkLength = Number(bulkHeader.value.slice(1));
        if (!Number.isInteger(bulkLength) || bulkLength < 0) throw new Error("Invalid bulk string length");

        index = bulkHeader.nextIndex;
        // Check whether complete string data has arrived
        if (buffer.length < index + bulkLength + 2) return null;

        // Extract exactly the specified number of bytes
        const value = buffer.toString(
            "utf8",
            index,
            index + bulkLength
        );

        result.push(value);
        index += bulkLength;

        if (buffer[index] !== 13 || buffer[index + 1] !== 10) throw new Error("Invalid bulk string terminator");
        index += 2;
    }

    return {result,bytesRead: index};
}

function executeCommand(reply, connection) {
    if (reply.length === 0) {
        connection.write("-ERR empty command\r\n");
        return;
    }
    const command = reply[0].toUpperCase();
    switch(command) {
        case 'PING':{
            connection.write("+PONG\r\n");
            break;
        }
        case 'SET':{
            if (reply.length !== 3) {
                connection.write("-ERR wrong number of arguments\r\n");
                break;
            }
            const key = reply[1];
            const value = reply[2];
            store.set(key, value);
            expiry.delete(key);
            connection.write("+OK\r\n");
            break;
        }
        case "MSET": {
            if (reply.length < 3 || reply.length % 2 === 0) {
                connection.write("-ERR wrong number of arguments\r\n");
                break;
            }

            for (let i = 1; i < reply.length; i += 2) {
                const key = reply[i];
                const value = reply[i + 1];
                store.set(key, value);
                expiry.delete(key);
            }

            connection.write("+OK\r\n");
            break;
        }
        case 'GET':{
            if (reply.length !== 2) {
                connection.write("-ERR wrong number of arguments\r\n");
                break;
            }
            const key = reply[1];
            removeIfExpired(key);

            if (!store.has(key)) {
                connection.write("$-1\r\n");
                break;
            }
            const value = store.get(key);
            connection.write(`$${Buffer.byteLength(value, "utf8")}\r\n${value}\r\n`);
            break;
        }
        case "MGET": {
            if (reply.length < 2) {
                connection.write("-ERR wrong number of arguments\r\n");
                break;
            }
            let response = `*${reply.length - 1}\r\n`;
            for (const key of reply.slice(1)) {
                removeIfExpired(key);
                if (!store.has(key)) response += "$-1\r\n";
                else {
                    const value = store.get(key);
                    response += `$${Buffer.byteLength(value, "utf8")}\r\n${value}\r\n`;
                }
            }
            connection.write(response);
            break;
        }
        case 'DEL':{
            if (reply.length < 2) {
                connection.write("-ERR wrong number of arguments\r\n");
                break;
            }
            let count = 0;

            for (const key of reply.slice(1)) {
                removeIfExpired(key);
                if (store.delete(key)) count++;
                expiry.delete(key);
            }

            connection.write(`:${count}\r\n`);
            break;
        }
        case 'EXISTS':{
            if (reply.length < 2) {
                connection.write("-ERR wrong number of arguments\r\n");
                break;
            }

            let count = 0;
            for (const key of reply.slice(1)) {
                removeIfExpired(key);
                if (store.has(key)) count++;
            }
            connection.write(`:${count}\r\n`);
            break;
        }
        case "FLUSHDB": {
            if (reply.length !== 1) {
                connection.write("-ERR wrong number of arguments\r\n");
                break;
            }

            store.clear();
            expiry.clear();

            connection.write("+OK\r\n");
            break;
        }
        case "KEYS": {
            if (reply.length !== 2) {
                connection.write("-ERR wrong number of arguments\r\n");
                break;
            }
            const pattern = reply[1];
            if (pattern !== "*") {
                connection.write("-ERR only KEYS * is currently supported\r\n");
                break;
            }
            const keys = [];
            for (const key of store.keys()) {
                removeIfExpired(key);
                if (store.has(key)) keys.push(key);
            }
            let response = `*${keys.length}\r\n`;
            for (const key of keys) response += `$${Buffer.byteLength(key, "utf8")}\r\n${key}\r\n`;

            connection.write(response);
            break;
        }
        case "INCR": {
            if (reply.length !== 2) {
                connection.write("-ERR wrong number of arguments\r\n");
                break;
            }
            const key = reply[1];
            removeIfExpired(key);

            let value = 0;
            if (store.has(key)) {
                const currentValue = store.get(key);
                if (!/^-?\d+$/.test(currentValue)) {
                    connection.write("-ERR value is not an integer or out of range\r\n");
                    break;
                }
                value = Number(currentValue);
            }

            if (!Number.isSafeInteger(value) || value >= Number.MAX_SAFE_INTEGER) {
                connection.write("-ERR increment would overflow\r\n");
                break;
            }

            value++;
            store.set(key, String(value));
            connection.write(`:${value}\r\n`);
            break;
        }
        case "DECR": {
            if (reply.length !== 2) {
                connection.write("-ERR wrong number of arguments\r\n");
                break;
            }

            const key = reply[1];
            removeIfExpired(key);

            let value = 0;
            if (store.has(key)) {
                const currentValue = store.get(key);
                if (!/^-?\d+$/.test(currentValue)) {
                    connection.write("-ERR value is not an integer or out of range\r\n");
                    break;
                }
                value = Number(currentValue);
            }

            if (!Number.isSafeInteger(value) || value <= Number.MIN_SAFE_INTEGER) {
                connection.write("-ERR decrement would overflow\r\n");
                break;
            }

            value--;
            store.set(key, String(value));
            connection.write(`:${value}\r\n`);
            break;
        }
        case "EXPIRE": {
            if (reply.length !== 3) {
                connection.write("-ERR wrong number of arguments\r\n");
                break;
            }
            const key = reply[1];
            const seconds = Number(reply[2]);
            if (!Number.isSafeInteger(seconds)) {
                connection.write("-ERR invalid expire time\r\n");
                break;
            }
            removeIfExpired(key);

            if (!store.has(key)) {
                connection.write(":0\r\n");
                break;
            }

            if (seconds <= 0) {
                store.delete(key);
                expiry.delete(key);
            } else expiry.set(key, Date.now() + seconds * 1000);
            connection.write(":1\r\n");
            break;
        }
        case "TTL": {
            if (reply.length !== 2) {
                connection.write("-ERR wrong number of arguments\r\n");
                break;
            }

            const key = reply[1];
            removeIfExpired(key);
            if (!store.has(key)) {
                connection.write(":-2\r\n");
                break;
            }

            const expiresAt = expiry.get(key);

            if (expiresAt === undefined) {
                connection.write(":-1\r\n");
                break;
            }

            const remaining = Math.floor((expiresAt - Date.now()) / 1000);
            connection.write(`:${remaining}\r\n`);
            break;
        }
        default:
            connection.write("-ERR unknown command\r\n");
    }
}


const server = net.createServer(connection => {
    server.on("error", (err) => {
        console.error("Server error:", err.message);
    });
    clients.add(connection);
    console.log("Client Connected...");
    let buffer = Buffer.alloc(0);
    connection.on("data", data => {
        buffer = Buffer.concat([buffer, data]);
        try{
            while(buffer.length > 0){
                const parsed = parseRESP(buffer);
                if (parsed === null) return ;
                executeCommand(parsed.result, connection);
                buffer = buffer.subarray(parsed.bytesRead);
            }
        }catch(err){
            connection.write("-ERR protocol error\r\n");
            connection.destroy();
        }
        
    });
    connection.on("close", () => {
        clients.delete(connection);
        console.log("Client disconnected");
    });
    connection.on("error", err => {
        console.log("Connection Error:", err.message);
    });
});

let shuttingDown = false;
let forceTimer;

function shutdown() {
    if (shuttingDown) return;

    shuttingDown = true;

    console.log("\nShutting down RedisLite...");

    clearInterval(expirationTimer);

    server.close(() => {
        clearTimeout(forceTimer);
        console.log("RedisLite server closed successfully.");
    });

    for (const client of clients) {
        client.end();
    }

    forceTimer = setTimeout(() => {
        console.log("Force closing remaining connections...");

        for (const client of clients) {
            client.destroy();
        }
    }, 5000);

    forceTimer.unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

const expirationTimer = setInterval(cleanupExpiredKeys, 1000);
expirationTimer.unref();
server.listen(1234, ()=>console.log(`Custom Redis Server running on port : 1234`));