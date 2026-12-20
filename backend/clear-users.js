require('dotenv').config();
const mongoose = require('mongoose');
const { connectMongoDB } = require('./config/mongodb');
const { MongoStudent, MongoCardRequest } = require('./models/mongoModels');

async function clearDatabase() {
  if (process.env.CONFIRM_CLEAR !== 'yes') {
    console.error('Refusing to run: set CONFIRM_CLEAR=yes to confirm database wipe.');
    process.exit(1);
  }
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_PRODUCTION_CLEAR !== 'yes') {
    console.error('Refusing to wipe a production database. Set ALLOW_PRODUCTION_CLEAR=yes as well if you really mean it.');
    process.exit(1);
  }

  try {
    if (!(await connectMongoDB())) {
      console.error('Could not connect to MongoDB (check MONGODB_URI). Aborting.');
      process.exit(1);
    }
    const requests = await MongoCardRequest.deleteMany({});
    const students = await MongoStudent.deleteMany({});
    console.log(`Deleted ${requests.deletedCount} card requests and ${students.deletedCount} students.`);
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('Error clearing database:', error);
    process.exit(1);
  }
}

clearDatabase();
