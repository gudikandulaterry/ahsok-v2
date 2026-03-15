import amqp from "amqplib";

const RABBIT_URL = process.env.RABBIT_URL || "amqp://guest:guest@localhost:5672";
const EXCHANGE = "orders.exchange";
const EXCHANGE_TYPE = "direct";
const RESPONSE_QUEUE = "orders.responses";
const RESPONSE_KEY = "orders.responses";

export async function startResponseConsumer(onResponse) {
  const connection = await amqp.connect(RABBIT_URL);
  const channel = await connection.createChannel();

  await channel.assertExchange(EXCHANGE, EXCHANGE_TYPE, { durable: true});
  await channel.assertQueue(RESPONSE_QUEUE, { durable: true });
  await channel.bindQueue(RESPONSE_QUEUE, EXCHANGE, RESPONSE_KEY);

  console.log("✅ Listening for responses on:", RESPONSE_QUEUE);

  await channel.consume(RESPONSE_QUEUE, (msg) => {
    if (!msg) return;

    const correlationId = msg.properties.correlationId;
    const body = msg.content.toString("utf8");

    // ack first to avoid duplicates (or after processing if you prefer)
    channel.ack(msg);

    let json;
    try {
      json = JSON.parse(body);
    } catch {
      json = body;
    }

    onResponse?.({ correlationId, payload: json });
  });
}