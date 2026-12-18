'use strict';
const mongoose = require('mongoose');

/**
 * Connects to MongoDB.
 *
 * The expected database name is checked so that a stray connection string can
 * never point setup or seeding at the V1 database.
 */
async function connectDB({ enforceName = false } = {}) {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    throw new Error('MONGO_URI is not set. Copy .env.example to .env and set your MongoDB connection string.');
  }

  mongoose.set('strictQuery', true);
  mongoose.connection.on('error', (err) => console.error('MongoDB connection error:', err.message));
  mongoose.connection.on('disconnected', () => console.warn('MongoDB disconnected'));

  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  } catch (err) {
    // Turn the driver's terse message into something actionable, because this
    // is by far the most common failure on a first run.
    const isAtlas = /mongodb\+srv/.test(uri);
    if (/ECONNREFUSED/.test(err.message)) {
      throw new Error(
        `Could not reach MongoDB at ${err.message.replace('connect ECONNREFUSED ', '')}.\n` +
        '  Is MongoDB running? On Windows:  Get-Service MongoDB\n' +
        '  If it is stopped, in an Administrator PowerShell:  Start-Service MongoDB\n' +
        '  If you meant to use Atlas, check MONGO_URI in .env starts with mongodb+srv://'
      );
    }
    if (/Authentication failed|bad auth/i.test(err.message)) {
      throw new Error(
        'MongoDB rejected the username or password in MONGO_URI.\n' +
        '  Check the database user under Atlas > Database Access.\n' +
        '  If the password contains @ : / ? # [ ] % it must be percent-encoded:\n' +
        '    node -e "console.log(encodeURIComponent(\'YourPassword\'))"'
      );
    }
    if (isAtlas && /ServerSelection|querySrv|ENOTFOUND/i.test(err.message)) {
      throw new Error(
        `Could not reach your Atlas cluster: ${err.message}\n` +
        '  Most often this is network access. In Atlas: Network Access > Add Current IP Address.\n' +
        '  Also check the cluster address in MONGO_URI is spelled correctly.'
      );
    }
    throw err;
  }

  const actual = mongoose.connection.name;
  const expected = process.env.EXPECTED_DB_NAME || 'studysphere_v2';
  if (enforceName && actual !== expected) {
    await mongoose.connection.close();
    throw new Error(
      `Refusing to continue: connected to database "${actual}" but EXPECTED_DB_NAME is "${expected}".\n` +
      'This guard exists so setup and seed scripts cannot touch the V1 database.\n' +
      'Check the database name at the end of MONGO_URI in your .env file.'
    );
  }

  console.log(`MongoDB connected: ${mongoose.connection.host}/${actual}`);
  return mongoose.connection;
}

module.exports = connectDB;
