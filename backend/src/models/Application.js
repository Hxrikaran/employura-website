const mongoose = require('mongoose');

const timelineEntrySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ['Applied', 'In Review', 'Interview', 'Offer', 'Rejected'],
      required: true
    },
    note: { type: String, trim: true, default: '' },
    at: { type: Date, default: Date.now }
  },
  { _id: false }
);

const applicationSchema = new mongoose.Schema(
  {
    job: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Job',
      required: true
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    role: { type: String, required: true, trim: true },
    company: { type: String, required: true, trim: true },
    location: { type: String, trim: true, default: '' },
    workModel: { type: String, trim: true, default: '' },
    salaryMin: { type: Number, default: 0 },
    salaryMax: { type: Number, default: 0 },
    applicantName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      minlength: [2, 'Full name must be at least 2 characters']
    },
    applicantEmail: {
      type: String,
      required: [true, 'Email address is required'],
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address']
    },
    portfolioUrl: { type: String, trim: true, default: '' },
    resumeName: { type: String, trim: true, default: '' },
    note: { type: String, trim: true, default: '' },
    status: {
      type: String,
      enum: ['Applied', 'In Review', 'Interview', 'Offer', 'Rejected'],
      default: 'Applied'
    },
    statusDetail: { type: String, trim: true, default: 'Application received' },
    interviewer: { type: String, trim: true, default: '' },
    timeline: {
      type: [timelineEntrySchema],
      default: () => [{ status: 'Applied', note: 'Application submitted' }]
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        ret.jobId = ret.job && ret.job._id ? ret.job._id.toString() : (ret.job ? ret.job.toString() : '');
        ret.appliedAt = ret.createdAt ? new Date(ret.createdAt).getTime() : Date.now();
        ret.date = ret.createdAt ? new Date(ret.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Just now';
        delete ret._id;
        delete ret.__v;
        return ret;
      }
    }
  }
);

applicationSchema.index({ job: 1, applicantEmail: 1 }, { unique: true });

module.exports = mongoose.model('Application', applicationSchema);
