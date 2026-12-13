const mongoose = require('mongoose');

const hiringManagerSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, default: '' },
    title: { type: String, trim: true, default: '' },
    quote: { type: String, trim: true, default: '' }
  },
  { _id: false }
);

const jobSchema = new mongoose.Schema(
  {
    legacyId: {
      type: String,
      trim: true,
      index: true,
      sparse: true
    },
    title: {
      type: String,
      required: [true, 'Job title is required'],
      trim: true,
      maxlength: [160, 'Job title cannot exceed 160 characters']
    },
    company: {
      type: String,
      required: [true, 'Company name is required'],
      trim: true,
      maxlength: [120, 'Company name cannot exceed 120 characters']
    },
    companyLogoText: {
      type: String,
      trim: true,
      maxlength: 4,
      default: 'CO'
    },
    companyColor: {
      type: String,
      trim: true,
      default: '#122C51'
    },
    location: {
      type: String,
      required: [true, 'Location is required'],
      trim: true
    },
    workModel: {
      type: String,
      enum: ['Remote', 'Hybrid', 'On-site'],
      default: 'Remote'
    },
    jobType: {
      type: String,
      enum: ['Full-Time', 'Part-Time', 'Contract', 'Internship'],
      default: 'Full-Time'
    },
    department: {
      type: String,
      trim: true,
      default: 'Engineering'
    },
    experience: {
      type: String,
      trim: true,
      default: 'Senior (4+ yrs)'
    },
    salaryMin: {
      type: Number,
      min: [0, 'Minimum salary must be non-negative'],
      default: 0
    },
    salaryMax: {
      type: Number,
      min: [0, 'Maximum salary must be non-negative'],
      default: 0
    },
    equity: { type: String, trim: true, default: '' },
    bonus: { type: String, trim: true, default: '' },
    matchScore: { type: Number, min: 0, max: 100, default: 90 },
    featured: { type: Boolean, default: false },
    postedTime: { type: String, trim: true, default: 'Just now' },
    postedTimestamp: { type: Number, default: () => Date.now() },
    verifiedCompany: { type: Boolean, default: false },
    verifiedHuman: { type: Boolean, default: false },
    isNewListing: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['active', 'expired', 'closed'],
      default: 'active'
    },
    expiresAt: { type: Date, default: null },
    skills: [{ type: String, trim: true }],
    hiringManager: { type: hiringManagerSchema, default: undefined },
    description: {
      type: String,
      required: [true, 'Role description is required'],
      trim: true
    },
    responsibilities: [{ type: String, trim: true }],
    qualifications: [{ type: String, trim: true }],
    perks: [{ type: String, trim: true }],
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        ret.isNew = Boolean(ret.isNewListing);
        delete ret._id;
        delete ret.__v;
        delete ret.isNewListing;
        return ret;
      }
    }
  }
);

jobSchema.index({ title: 'text', company: 'text', description: 'text', skills: 'text' });

module.exports = mongoose.model('Job', jobSchema);
