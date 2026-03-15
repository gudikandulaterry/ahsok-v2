import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config({ path: "database.env" });

export async function connectDB() {
  // If no MONGO_URI, skip MongoDB connection
  if (!process.env.MONGO_URI) {
    console.log("⚠️ No MONGO_URI provided, using file-based storage");
    return false;
  }

  try {
    console.log("🔄 Attempting to connect to MongoDB:", process.env.MONGO_URI);
    await mongoose.connect(process.env.MONGO_URI);
    console.log("✅ Connected to MongoDB successfully");
    return true;
  } catch (err) {
    console.log("⚠️ MongoDB connection failed, using file-based storage:", err.message);
    console.log("   Make sure MongoDB is running: mongod --dbpath <path>");
    return false;
  }
}
