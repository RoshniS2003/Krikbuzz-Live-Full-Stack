import mongoose from 'mongoose';
const { Schema, model, Types } = mongoose;

const User = model('User', new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['fan', 'admin'], default: 'fan' },
}, { timestamps: true }));

const Match = model('Match', new Schema({
  _id: String,
  teams: [String],
  status: String,
  cycle: Number,
  lastSeq: Number,
}, { timestamps: true }));

const ballSchema = new Schema({
  matchId: String, seq: Number, cycle: Number, innings: Number, over: Number, ballInOver: Number,
  battingTeam: String, striker: String, nonStriker: String, bowler: String,
  runsBat: Number, extras: { type: { type: String }, runs: Number },
  wicket: Schema.Types.Mixed, isLegal: Boolean, totalRuns: Number,
  inningsEnd: Boolean, after: Schema.Types.Mixed,
  commentary: String, commentarySource: { type: String, default: 'template' },
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false, minimize: false });
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1 });
const Ball = model('Ball', ballSchema);

const predictionSchema = new Schema({
  userId: { type: Types.ObjectId, ref: 'User' }, matchId: String,
  cycle: Number, innings: Number, over: Number, bucket: String,
  status: { type: String, enum: ['pending', 'scored', 'void'], default: 'pending' },
  points: { type: Number, default: 0 },
}, { timestamps: true });
predictionSchema.index({ userId: 1, matchId: 1, cycle: 1, innings: 1, over: 1 }, { unique: true });
predictionSchema.index({ matchId: 1, status: 1 });
const Prediction = model('Prediction', predictionSchema);

const chatSchema = new Schema({
  userId: { type: Types.ObjectId, ref: 'User' }, matchId: String, name: String, text: String,
  moderationStatus: { type: String, enum: ['checked', 'unverified'] },
}, { timestamps: true });
chatSchema.index({ matchId: 1, createdAt: -1 });
const ChatMessage = model('ChatMessage', chatSchema);

export const models = { User, Match, Ball, Prediction, ChatMessage };
export { User, Match, Ball, Prediction, ChatMessage };
