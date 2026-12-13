const fs = require('fs');
const path = require('path');
const Job = require('../models/Job');
const User = require('../models/User');
const CandidateProfile = require('../models/CandidateProfile');
const Application = require('../models/Application');

async function seedDatabaseIfEmpty() {
  const jobCount = await Job.countDocuments();
  if (jobCount === 0) {
    const jobsPath = path.join(__dirname, '..', '..', 'data', 'jobs.json');
    if (fs.existsSync(jobsPath)) {
      const raw = JSON.parse(fs.readFileSync(jobsPath, 'utf8'));
      const docs = raw.map(item => ({
        legacyId: item.id || undefined,
        title: item.title,
        company: item.company,
        companyLogoText: item.companyLogoText || (item.company || 'CO').slice(0, 2).toUpperCase(),
        companyColor: item.companyColor || '#122C51',
        location: item.location,
        workModel: item.workModel || 'Remote',
        jobType: item.jobType || 'Full-Time',
        department: item.department || 'Engineering',
        experience: item.experience || 'Senior (4+ yrs)',
        salaryMin: Number(item.salaryMin) || 0,
        salaryMax: Number(item.salaryMax) || 0,
        equity: item.equity || '',
        bonus: item.bonus || '',
        matchScore: Number(item.matchScore) || 90,
        featured: Boolean(item.featured),
        postedTime: item.postedTime || 'Recently',
        postedTimestamp: Number(item.postedTimestamp) || Date.now(),
        verifiedCompany: false,
        verifiedHuman: Boolean(item.verifiedHuman),
        isNewListing: Boolean(item.isNew),
        status: 'active',
        skills: Array.isArray(item.skills) ? item.skills : [],
        hiringManager: item.hiringManager
          ? {
              name: item.hiringManager.name || '',
              title: item.hiringManager.title || '',
              quote: item.hiringManager.quote || ''
            }
          : undefined,
        description: item.description || '',
        responsibilities: Array.isArray(item.responsibilities) ? item.responsibilities : [],
        qualifications: Array.isArray(item.qualifications) ? item.qualifications : [],
        perks: Array.isArray(item.perks) ? item.perks : []
      }));
      await Job.insertMany(docs);
      console.log(`[Seed] Inserted ${docs.length} jobs from data/jobs.json`);
    }
  }

  const userCount = await User.countDocuments();
  if (userCount === 0) {
    const passwordHash = await User.hashPassword('CraftSystems2026!');
    const sampleJobs = await Job.find().limit(4);
    const savedIds = sampleJobs.slice(1, 3).map(j => j._id);

    const demoUser = await User.create({
      name: 'Harish Kumar',
      email: 'harish@employura.com',
      passwordHash,
      savedJobs: savedIds
    });

    await CandidateProfile.create({
      user: demoUser._id,
      fullName: 'Harish Kumar',
      headline: 'Staff Product Designer & Design Systems Lead',
      email: 'harish@employura.com',
      location: 'San Francisco, CA (Open to Remote)',
      portfolioUrl: 'https://harishkumar.design',
      summary: 'Product designer and front-end architect with 7+ years building design systems, accessible component libraries, and B2B workflow software.',
      skills: ['Figma', 'Design Systems', 'TypeScript', 'React', 'Accessibility (WCAG)'],
      experience: [
        {
          role: 'Staff Product Designer',
          company: 'Northstar Systems',
          period: '2023 – Present',
          summary: 'Lead design system tokens and core workspace UX across web and desktop clients.'
        }
      ],
      education: [
        {
          degree: 'B.S. in Human-Computer Interaction',
          institution: 'University of California, San Diego',
          year: '2018'
        }
      ],
      resume: {
        fileName: 'Harish_Kumar_Resume_2026.pdf',
        fileSize: '420 KB',
        updatedAt: 'Oct 10, 2026',
        url: ''
      }
    });

    if (sampleJobs.length >= 2) {
      await Application.create([
        {
          job: sampleJobs[0]._id,
          user: demoUser._id,
          role: sampleJobs[0].title,
          company: sampleJobs[0].company,
          location: sampleJobs[0].location,
          workModel: sampleJobs[0].workModel,
          salaryMin: sampleJobs[0].salaryMin,
          salaryMax: sampleJobs[0].salaryMax,
          applicantName: demoUser.name,
          applicantEmail: demoUser.email,
          status: 'Interview',
          statusDetail: 'Portfolio walkthrough scheduled',
          interviewer: sampleJobs[0].hiringManager?.name || 'Hiring Lead',
          timeline: [
            { status: 'Applied', note: 'Application submitted' },
            { status: 'In Review', note: 'Reviewed by hiring team' },
            { status: 'Interview', note: 'Interview scheduled' }
          ]
        },
        {
          job: sampleJobs[2] ? sampleJobs[2]._id : sampleJobs[1]._id,
          user: demoUser._id,
          role: (sampleJobs[2] || sampleJobs[1]).title,
          company: (sampleJobs[2] || sampleJobs[1]).company,
          location: (sampleJobs[2] || sampleJobs[1]).location,
          workModel: (sampleJobs[2] || sampleJobs[1]).workModel,
          salaryMin: (sampleJobs[2] || sampleJobs[1]).salaryMin,
          salaryMax: (sampleJobs[2] || sampleJobs[1]).salaryMax,
          applicantName: demoUser.name,
          applicantEmail: demoUser.email,
          status: 'In Review',
          statusDetail: 'Under technical portfolio review',
          timeline: [
            { status: 'Applied', note: 'Application submitted' },
            { status: 'In Review', note: 'Under team review' }
          ]
        }
      ]);
    }

    console.log('[Seed] Created demo candidate account (harish@employura.com)');
  }
}

module.exports = { seedDatabaseIfEmpty };
