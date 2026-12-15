import mongoose from 'mongoose';

export function connectDatabase(uri) {
  return mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5_000,
    heartbeatFrequencyMS: 1_000,
  });
}

export function disconnectDatabase() {
  return mongoose.disconnect();
}

export function isDatabaseReady() {
  return mongoose.connection.readyState === mongoose.STATES.connected;
}
