// Creates (or re-activates) a Senior Verifier account from the command line.
// This is the administrator-controlled path for the very first senior; after that,
// admins can also manage seniors from the Admin dashboard → Seniors.
//
//   npm run create:senior -- --name "Dr. Asha Rao" --email asha.rao@college.edu.in --department "CSE" --designation "Assistant Professor"
//
// The password is read from SENIOR_PASSWORD, or asked for interactively (never passed as an argument,
// so it doesn't end up in shell history).

require('dotenv').config({ quiet: true });
const readline = require('readline');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const { SENIOR_EMAIL_DOMAINS } = require('../config/constants');

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.stdoutMuted = true;
    rl._writeToOutput = (s) => rl.output.write(rl.stdoutMuted && !s.startsWith(question) ? '*' : s);
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function main() {
  const email = String(arg('email') || '').trim().toLowerCase();
  const name = String(arg('name') || '').trim();
  if (!email || !name) throw new Error('Usage: npm run create:senior -- --name "Full Name" --email official@college.edu [--department X] [--designation Y]');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error('That is not a valid email address');
  if (SENIOR_EMAIL_DOMAINS.length && !SENIOR_EMAIL_DOMAINS.includes(email.split('@')[1])) {
    throw new Error(`Senior emails must be on: ${SENIOR_EMAIL_DOMAINS.join(', ')} (SENIOR_EMAIL_DOMAINS)`);
  }
  const password = process.env.SENIOR_PASSWORD || (await askHidden('Password for the senior account: '));
  if (!/^(?=.*[A-Za-z])(?=.*\d).{8,72}$/.test(password)) throw new Error('Password must be 8-72 characters with at least one letter and one number');

  await connectDB();
  const existing = await User.findOne({ email });
  if (existing && existing.role !== 'senior') {
    throw new Error(`${email} is already a ${existing.role} account. Seniors need a separate official account`);
  }
  const fields = { name, role: 'senior', isActive: true, passwordHash: await User.hashPassword(password), passwordChangedAt: existing ? new Date() : undefined };
  if (arg('department')) fields.department = arg('department');
  if (arg('designation')) fields.designation = arg('designation');

  if (existing) {
    Object.assign(existing, fields);
    await existing.save();
    console.log(`Senior account updated: ${email}`);
  } else {
    await User.create({ email, ...fields });
    console.log(`Senior account created: ${email}`);
  }
  console.log('They can sign in at /senior/login');
}

main()
  .catch((err) => {
    console.error(`\n${err.message}\n`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.connection.close());
