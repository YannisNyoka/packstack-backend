import { Conversation } from '../models/Conversation.js';
import { Message } from '../models/Message.js';
import { Customer } from '../models/Customer.js';
import { User } from '../models/User.js';
import { ApiError } from '../lib/ApiError.js';
import { sendNewMessageToCustomer, sendNewMessageToStaff } from './notificationService.js';

async function findOrCreateConversation(customerId) {
  let conversation = await Conversation.findOne({ customerId });
  if (!conversation) conversation = await Conversation.create({ customerId });
  return conversation;
}

export async function listConversationsForStaff() {
  return Conversation.find({}).sort({ lastMessageAt: -1 }).populate('customerId', 'name phone email');
}

export async function getConversationForStaff(conversationId) {
  const conversation = await Conversation.findById(conversationId).populate('customerId', 'name phone email');
  if (!conversation) throw ApiError.notFound('Conversation not found');
  const messages = await Message.find({ conversationId }).sort({ createdAt: 1 });
  if (conversation.staffUnread) {
    conversation.staffUnread = false;
    await conversation.save();
  }
  return { conversation, messages };
}

export async function getUnreadCountForStaff() {
  return Conversation.countDocuments({ staffUnread: true });
}

/**
 * Either replies to an existing thread (conversationId) or starts a new one
 * (customerId) - same entry point either way, since both end up creating a
 * Message against a Conversation that may need to be created first.
 */
export async function sendMessageAsStaff({ tenant, conversationId, customerId, body, staffUserId }) {
  const staffUser = await User.findById(staffUserId);
  if (!staffUser) throw ApiError.notFound('Staff account not found');

  let conversation;
  if (conversationId) {
    conversation = await Conversation.findById(conversationId);
    if (!conversation) throw ApiError.notFound('Conversation not found');
  } else {
    const customer = await Customer.findById(customerId);
    if (!customer) throw ApiError.notFound('Customer not found');
    conversation = await findOrCreateConversation(customerId);
  }

  const message = await Message.create({ conversationId: conversation._id, senderType: 'staff', senderName: staffUser.email, body });

  conversation.lastMessageAt = message.createdAt;
  conversation.lastMessagePreview = body;
  conversation.customerUnread = true;
  await conversation.save();

  const customer = await Customer.findById(conversation.customerId);
  sendNewMessageToCustomer({ tenant, customer, preview: body }).catch((err) => {
    console.error(`[messagingService] Failed to notify customer of new message: ${err.message}`);
  });

  return { conversation, message };
}

export async function getMyConversation(customerId) {
  const conversation = await Conversation.findOne({ customerId });
  if (!conversation) return { conversation: null, messages: [] };

  const messages = await Message.find({ conversationId: conversation._id }).sort({ createdAt: 1 });
  if (conversation.customerUnread) {
    conversation.customerUnread = false;
    await conversation.save();
  }
  return { conversation, messages };
}

export async function sendMessageAsCustomer({ tenant, customerId, body }) {
  const customer = await Customer.findById(customerId);
  if (!customer) throw ApiError.notFound('Account not found');

  const conversation = await findOrCreateConversation(customerId);
  const message = await Message.create({ conversationId: conversation._id, senderType: 'customer', senderName: customer.name, body });

  conversation.lastMessageAt = message.createdAt;
  conversation.lastMessagePreview = body;
  conversation.staffUnread = true;
  await conversation.save();

  const owner = await User.findOne({ role: 'owner' });
  if (owner) {
    sendNewMessageToStaff({ tenant, owner, customer, preview: body }).catch((err) => {
      console.error(`[messagingService] Failed to notify staff of new message: ${err.message}`);
    });
  }

  return { conversation, message };
}
