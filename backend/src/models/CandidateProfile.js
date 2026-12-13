const mongoose = require('mongoose');

const experienceSchema = new mongoose.Schema(
  {
    role: { type: String, required: true, trim: true },
    company: { type: String, required: true, trim: true },
    period: { type: String, trim: true, default: '' },
    summary: { type: String, trim: true, default: '' }
  },
  { _id: true }
);

const educationSchema = new mongoose.Schema(
  {
    degree: { type: String, required: true, trim: true },
    institution: { type: String, required: true, trim: true },
    year: { type: String, trim: true, default: '' }
  },
  { _id: true }
);

const candidateProfileSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true
    },
    fullName: { type: String, trim: true, default: '' },
    headline: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, lowercase: true, default: '' },
    location: { type: String, trim: true, default: '' },
    portfolioUrl: { type: String, trim: true, default: '' },
    summary: { type: String, trim: true, default: '' },
    skills: [{ type: String, trim: true }],
    experience: [experienceSchema],
    education: [educationSchema],
    resume: {
      fileName: { type: String, trim: true, default: '' },
      fileSize: { type: String, trim: true, default: '' },
      updatedAt: { type: String, trim: true, default: '' },
      url: { type: String, trim: true, default: '' }
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      }
    }
  }
);

module.exports = mongoose.model('CandidateProfile', candidateProfileSchema);
