import { createServer } from "node:http"

const hostname = "127.0.0.1"
const port = 7070

const server = createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/ping") {
    res.writeHead(200, { "Content-Type": "text/plain" })
    return res.end("OK")
  }

  if (req.method === "POST" && req.url === "/sink") {
    // Sleep for 5ms to 10ms
    await sleep(5, 10)

    res.writeHead(200, { "Content-Type": "application/json" })
    return res.end(JSON.stringify({ status: "OK" }))
  }

  res.writeHead(404, { "Content-Type": "text/plain" })
  res.end("Not Found")
})

function sleep(min, max) {
  const delay = Math.floor(Math.random() * (max - min + 1)) + min
  return new Promise((resolve) => setTimeout(resolve, delay))
}

server.listen(port, hostname, () => {
  console.log(`Server running at http://${hostname}:${port}/`)
})
