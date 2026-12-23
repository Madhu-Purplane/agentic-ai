// server/services/agentService.js
// Creates the ShopMATE support agent and exports a single function
// that the route handler calls with a user message.

require('dotenv').config();
const { createAgent } = require('langchain');
const { checkOrderStatusTool, searchProductsTool, getRefundPolicyTool } = require('../tools/shopTools');

// The agent is created once when the module loads.
// createAgent accepts a model string in "provider:model" format,
// a list of tools, and an optional system prompt.
const agent = createAgent({
  model: 'google-genai:gemini-3.5-flash-lite',
  tools: [checkOrderStatusTool, searchProductsTool, getRefundPolicyTool],
  systemPrompt:
    'You are a helpful customer support assistant for ShopMATE, an online store. ' +
    'Use the available tools to answer questions about orders, products, and the refund policy. ' +
    'Always be polite and concise. If you cannot find the information, say so clearly.',
});

function extractTextContent(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : part?.text || ''))
      .filter(Boolean)
      .join('\n');
  }
  return String(content ?? '');
}

// runShopAgent sends one user message (plus optional conversation history)
// to the agent and returns the final text answer. The agent may call one or
// more tools internally before producing that answer.
async function runShopAgent(userMessage, history = []) {
  const formattedHistory = (Array.isArray(history) ? history : [])
    .filter((msg) => msg && typeof msg.content === 'string' && msg.content.trim())
    .map((msg) => ({
      role: msg.role === 'model' || msg.role === 'assistant' ? 'assistant' : 'user',
      content: msg.content,
    }));

  const result = await agent.invoke({
    messages: [...formattedHistory, { role: 'user', content: userMessage }],
  });

  const lastMessage = result.messages.at(-1);
  return extractTextContent(lastMessage?.content);
}

module.exports = { runShopAgent };