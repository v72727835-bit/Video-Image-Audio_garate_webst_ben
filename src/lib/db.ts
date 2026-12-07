import mongoose from "mongoose";

const MONGODB_URI = process.env.MONGODB_URI || "";

interface Cached {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

// Preserve connection across hot reloads in dev / serverless invocations.
const globalForMongoose = global as unknown as { _mongoose?: Cached };
const cached: Cached = globalForMongoose._mongoose || { conn: null, promise: null };
globalForMongoose._mongoose = cached;

export async function connectDB() {
  if (!MONGODB_URI) {
    throw new Error(
      "MONGODB_URI is not set. Add it to .env.local (MongoDB Atlas or local mongod)."
    );
  }
  // Only reuse a LIVE connection. readyState 1 = connected; anything else
  // (0 disconnected, 2 connecting, 3 disconnecting) means the cached handle is
  // stale — returning it makes every query hang/fail forever (this is what wedged
  // login on the long-running container). Drop it and reconnect instead.
  if (cached.conn && mongoose.connection.readyState === 1) return cached.conn;
  if (cached.conn && mongoose.connection.readyState !== 1) {
    cached.conn = null;
    cached.promise = null;
  }
  if (!cached.promise) {
    // Fail fast instead of hanging ~30s on the mongoose default when Mongo is
    // briefly unreachable, and clear the cached promise on failure so a later
    // call can reconnect (otherwise one transient outage wedges the process).
    cached.promise = mongoose
      .connect(MONGODB_URI, {
        dbName: process.env.MONGODB_DB || "lumina_studio",
        bufferCommands: false,
        serverSelectionTimeoutMS: 8000,
      })
      .catch((e) => {
        cached.promise = null;
        throw e;
      });
  }
  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null;
    throw e;
  }
  return cached.conn;
}
