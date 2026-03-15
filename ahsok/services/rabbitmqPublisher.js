import amqp from "amqplib";

let connection = null;
let channel = null;

async function connectRabbitMQ() {
  // Reuse only if channel is still open
  if (channel) return channel;

  connection = await amqp.connect("amqp://guest:guest@localhost:5672");

  // Handle unexpected connection close
  connection.on("close", () => {
    console.error("❌ RabbitMQ connection closed. Reconnecting...");
    connection = null;
    channel = null;
  });

  connection.on("error", (err) => {
    console.error("❌ RabbitMQ connection error:", err.message);
  });

  channel = await connection.createChannel();

  // Ensure exchange exists
  await channel.assertExchange("orders.exchange", "direct", { durable: true });

  // Ensure queue exists
  await channel.assertQueue("orders.requests", { durable: true });

  // Bind queue to exchange
  await channel.bindQueue(
    "orders.requests",
    "orders.exchange",
    "orders.requests"
  );

  console.log("✅ RabbitMQ connected and channel created");

  return channel;
}

export async function publishOrderToRabbitMQ(order) {
  try {
    const ch = await connectRabbitMQ();

    // Ensure correlationId exists
    if (!order.correlationId) {
      order.correlationId = "ORD-" + Date.now();
    }

    const messageBuffer = Buffer.from(JSON.stringify(order));

    ch.publish("orders.exchange", "orders.requests", messageBuffer, {
      contentType: "application/json",
      correlationId: order.correlationId,
      persistent: true, // VERY IMPORTANT
    });

    console.log("📤 Order published to RabbitMQ:", order.correlationId);
  } catch (err) {
    console.error("❌ Failed to publish order:", err.message);
  }
}
