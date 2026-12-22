// Swaps the Student and CardRequest models for in-memory ones, for tests and the Kora demo.
// Records are real Mongoose documents (same fields, defaults and validation) that are never
// sent to a database.
const { MongoStudent, MongoCardRequest } = require('../../models/mongoModels');
const { translateWhere } = require('../../models/mongoAdapter');
const models = require('../../models');

const OPERATORS = {
  $eq: (a, b) => a === b,
  $ne: (a, b) => a !== b,
  $in: (a, list) => list.includes(a),
  $nin: (a, list) => !list.includes(a),
  $gt: (a, b) => a > b,
  $gte: (a, b) => a >= b,
  $lt: (a, b) => a < b,
  $lte: (a, b) => a <= b
};
const plain = (value) => (value && value._bsontype === 'ObjectId' ? String(value) : value);

function matches(doc, filter) {
  return Object.entries(filter).every(([key, wanted]) => {
    if (key === '$or') return wanted.some((part) => matches(doc, part));
    if (key === '$and') return wanted.every((part) => matches(doc, part));
    const actual = plain(doc[key]);
    const isCondition = wanted && typeof wanted === 'object' && Object.keys(wanted).some((k) => OPERATORS[k]);
    if (!isCondition) return actual === plain(wanted);
    return Object.entries(wanted).every(([op, value]) => OPERATORS[op](actual, Array.isArray(value) ? value.map(plain) : plain(value)));
  });
}

function useMemoryStore() {
  const students = [];
  const requests = [];

  const install = (adapter, Model, rows, onCreate = () => {}) => {
    const find = (where) => rows.filter((row) => matches(row, translateWhere(where)));
    adapter.findOne = async ({ where } = {}) => find(where)[0] || null;
    adapter.findByPk = async (id) => rows.find((row) => String(row._id) === String(id)) || null;
    adapter.findAll = async ({ where } = {}) => find(where).reverse();
    adapter.count = async ({ where } = {}) => find(where).length;
    adapter.create = async (data) => {
      const doc = new Model(data);
      doc.createdAt = new Date();
      doc.save = async () => { await doc.validate(); return doc; };
      await doc.save();
      onCreate(doc);
      rows.push(doc);
      return doc;
    };
  };

  install(models.Student, MongoStudent, students);
  install(models.CardRequest, MongoCardRequest, requests, (doc) => {
    const student = students.find((s) => String(s._id) === String(doc.studentId));
    Object.defineProperty(doc, 'student', { value: student });
  });
  return { students, requests };
}

module.exports = { useMemoryStore };
