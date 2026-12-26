import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { User } from './models.js';

export const publicUser = (u) => ({ id: String(u._id), name: u.name, email: u.email, role: u.role });
const tokenFor = (u) => jwt.sign({ id: String(u._id), role: u.role }, config.jwtSecret, { expiresIn: '7d' });
const isText = (v) => typeof v === 'string' && v.trim().length > 0;

export async function signup(req, res) {
  const { email, password, name } = req.body || {};
  if (!isText(email) || !/^\S+@\S+\.\S+$/.test(email.trim()) || !isText(name) || name.length > 40) {
    return res.status(400).json({ error: 'Enter a valid name and email' });
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
    return res.status(400).json({ error: 'Password must be 8 to 72 characters' });
  }
  try {
    // role is never read from the request: signup always creates a fan
    const user = await User.create({ email, name, passwordHash: await bcrypt.hash(password, 10) });
    res.status(201).json({ token: tokenFor(user), user: publicUser(user) });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'Email already registered' });
    throw e;
  }
}

export async function login(req, res) {
  const { email, password } = req.body || {};
  if (!isText(email) || !isText(password)) return res.status(400).json({ error: 'Email and password required' });
  const user = await User.findOne({ email: email.trim().toLowerCase() });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ error: 'Wrong email or password' });
  }
  res.json({ token: tokenFor(user), user: publicUser(user) });
}

export async function requireAuth(req, res, next) {
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    const { id } = jwt.verify(token, config.jwtSecret);
    req.user = await User.findById(id).lean();
  } catch { req.user = null; }
  if (!req.user) return res.status(401).json({ error: 'Please log in' });
  next();
}

export const requireAdmin = (req, res, next) =>
  (req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Admin only' }));

export async function seedAdmin() {
  const { adminEmail: email, adminPassword: password } = config;
  if (!email) return;
  const existing = await User.findOne({ email }).lean();
  if (existing) { // never take over an existing account
    if (existing.role !== 'admin') console.warn(`ADMIN_EMAIL ${email} is already a fan account. Use a different email.`);
    return;
  }
  if (password.length < 8) return console.warn('Admin not created: ADMIN_PASSWORD needs 8+ characters');
  await User.create({ email, name: 'Admin', role: 'admin', passwordHash: await bcrypt.hash(password, 10) });
}
