import { createServer } from "node:http"
import { randomUUID } from "node:crypto"

const hostname = "127.0.0.1"
const port = Number(process.env.MOCK_SINK_PORT ?? 7070)

const server = createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/ping") {
    res.writeHead(200, { "Content-Type": "text/plain" })
    return res.end("OK")
  }

  if (req.method === "POST" && req.url === "/sink") {
    await sleep(5, 10)
    res.writeHead(200, { "Content-Type": "application/json" })
    return res.end(JSON.stringify({ status: "OK" }))
  }

  if (req.method === "POST" && req.url === "/emails") {
    await sleep(5, 10)
    res.writeHead(200, { "Content-Type": "application/json" })
    return res.end(JSON.stringify({ id: `mock_${randomUUID()}` }))
  }

  res.writeHead(404, { "Content-Type": "text/plain" })
  res.end("Not Found")
})

function sleep(min, max) {
  const delay = Math.floor(Math.random() * (max - min + 1)) + min
  return new Promise((resolve) => setTimeout(resolve, delay))
}

server.listen(port, hostname, () => {
  console.log(`Mock sink running at http://${hostname}:${port}/`)
})
