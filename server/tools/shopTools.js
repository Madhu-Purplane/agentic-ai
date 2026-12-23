// server/tools/shopTools.js
// Three LangChain tools for the ShopMATE support agent.
// Each tool is defined in two steps:
//   Step 1 -- a plain async function with the real server logic.
//   Step 2 -- tool(function, { name, description, schema }) wraps it.
// The model reads the name, description, and schema to decide when and
// how to call the tool. Your server runs the function and returns the result.

const { tool } = require('@langchain/core/tools');
const { z } = require('zod');
const { Pinecone } = require('@pinecone-database/pinecone');
const { generateEmbedding } = require('../services/aiService');
const { getDB } = require('../config/db');

const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
const index = pinecone.index({ name: process.env.PINECONE_INDEX });

// =============================================================
// Tool A: check_order_status
// =============================================================

// Step 1: the plain function -- your real server logic
async function fetchOrderStatusFunction({ orderId }) {
  try {
    const db = getDB();
    const normalizedId = String(orderId || '').trim();
    const order = await db.collection('orders').findOne({
      orderId: { $regex: new RegExp(`^${normalizedId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
    });

    if (!order) {
      return `No order found with id ${orderId}.`;
    }

    const itemList = (order.items || [])
      .map((item) => `${item.quantity}x ${item.name}`)
      .join(', ');

    return (
      `Order ${order.orderId} contains: ${itemList}. ` +
      `Current status: ${order.status}.`
    );
  } catch (err) {
    return `Could not look up order ${orderId}: ${err.message}`;
  }
}

// Step 2: wrap it as a LangChain tool so the model can call it
const checkOrderStatusTool = tool(fetchOrderStatusFunction, {
  name: 'check_order_status',
  description:
    'Look up the current status of a customer order by its order id. ' +
    'Use this when the customer asks where their order is or what it contains.',
  schema: z.object({
    orderId: z
      .string()
      .describe('The order id to look up, for example ORD-1001.'),
  }),
});

// =============================================================
// Tool B: search_products
// =============================================================

// Step 1: the plain function
async function findProductsFuntion({ query }) {
  try {
    const vector = await generateEmbedding(query);

    const terms = String(query || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 1 && !stopWords.has(t));

    const allProducts = await db.collection('products').find({}).toArray();
    if (allProducts.length === 0) {
      return 'No products are currently in the catalog.';
    }

    let matches = [];
    if (terms.length > 0) {
      matches = allProducts
        .map((product) => {
          const haystack = `${product.name} ${product.category} ${product.description || ''}`.toLowerCase();
          const score = terms.reduce((acc, term) => (haystack.includes(term) ? acc + 1 : acc), 0);
          return { product, score };
        })
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 5)
        .map((entry) => entry.product);
    }

    if (matches.length === 0) {
      return 'No products found matching that description.';
    }

    const results = matches
      .map(
        (p, i) =>
          `${i + 1}. ${p.name} (${p.category}) - $${p.price} [${p.stock > 0 ? `${p.stock} in stock` : 'Out of stock'}]`
      )
      .join('\n');

    return `Here are the closest matching products:\n${results}`;
  } catch (err) {
    return `Product search failed: ${err.message}`;
  }
}

// Step 2: wrap it as a LangChain tool
const searchProductsTool = tool(findProductsFuntion, {
  name: 'search_products',
  description:
    'Search the ShopMATE product catalog using a natural language description. ' +
    'Use this when the customer asks whether a product is available or wants product recommendations.',
  schema: z.object({
    query: z
      .string()
      .describe(
        'A natural language description of what the customer is looking for, ' +
          'for example "wireless headphones" or "running shoes".'
      ),
  }),
});

// =============================================================
// Tool C: get_refund_policy
// =============================================================

// Step 1: the plain function
async function fetchRefundPolicyFunction({ question }) {
  try {
    const policyIndex = index.namespace('refund-policy');

    const response = await policyIndex.documents.search({
      scoreBy: [
        {
          type: 'embed',
          field: 'chunk_text',
          query: question,
        },
      ],
      topK: 3,
      includeFields: ['chunk_text', 'title'],
    });

    const matches = response.matches || [];

    if (matches.length === 0) {
      return 'No relevant policy information found for that question.';
    }

    const policyText = matches
      .map((match) => match.chunk_text || '')
      .filter(Boolean)
      .join('\n\n');

    if (!policyText) {
      return 'No relevant policy information found for that question.';
    }

    return `Relevant policy information:\n\n${policyText}`;
  } catch (err) {
    return `Could not retrieve policy: ${err.message}`;
  }
}

// Step 2: wrap it as a LangChain tool
const getRefundPolicyTool = tool(fetchRefundPolicyFunction, {
  name: 'get_refund_policy',
  description:
    'Retrieve the relevant section of the ShopMATE refund and returns policy. ' +
    'Use this when the customer asks about returns, refunds, exchanges, or damaged items.',
  schema: z.object({
    question: z
      .string()
      .describe(
        'The customer question about refunds or returns, ' +
          'for example "Can I return a damaged item?" or "How many days do I have to return?"'
      ),
  }),
});

module.exports = { checkOrderStatusTool, searchProductsTool, getRefundPolicyTool };