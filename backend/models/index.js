// MongoDB is the only datastore. The adapters expose a Sequelize-style API
// (findAll, findOne, create, where with Op.*) on top of Mongoose.
const {
  StudentAdapter,
  CardRequestAdapter,
  ContactMessageAdapter,
  ChatMessageAdapter,
  FloatEntryAdapter
} = require('./mongoAdapter');

module.exports = {
  Student: StudentAdapter,
  CardRequest: CardRequestAdapter,
  ContactMessage: ContactMessageAdapter,
  ChatMessage: ChatMessageAdapter,
  FloatEntry: FloatEntryAdapter
};
