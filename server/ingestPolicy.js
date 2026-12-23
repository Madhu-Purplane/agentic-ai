
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const pdf = require("pdf-parse");
const { Pinecone } = require("@pinecone-database/pinecone");

const pinecone = new Pinecone({
    apiKey: process.env.PINECONE_API_KEY
});

const indexName = process.env.PINECONE_INDEX;
const namespace = "refund-policy";

// Initialize Pinecone index
const index = pinecone.index(indexName);

// Split text into chunks
function chunkText(text, size = 500) {
    const chunks = [];

    for (let i = 0; i < text.length; i += size) {
        const chunk = text.substring(i, i + size).trim();

        if (chunk) {
            chunks.push(chunk);
        }
    }

    return chunks;
}

async function ingest() {
    try {
        // 1. Read PDF
        const pdfPath = path.join(__dirname, "Refund_Policy.pdf");

        if (!fs.existsSync(pdfPath)) {
            throw new Error("Refund_Policy.pdf not found");
        }

        const buffer = fs.readFileSync(pdfPath);
        const data = await pdf(buffer);

        const policyText = data.text;

        if (!policyText.trim()) {
            throw new Error("PDF contains no readable text");
        }

        console.log("PDF extracted successfully");

        // 2. Split into chunks
        const chunks = chunkText(policyText);

        console.log("Total chunks:", chunks.length);

        // 3. Prepare documents
        const documents = chunks.map((chunk, i) => ({
            _id: `policy_chunk_${i}`,
            title: `Refund Policy - Chunk ${i + 1}`,
            chunk_text: chunk
        }));

        // 4. Upload using Pinecone Documents API
        const host = (await pinecone.describeIndex(indexName)).host;

        const response = await fetch(
            `https://${host}/namespaces/${encodeURIComponent(namespace)}/documents/upsert`,
            {
                method: "POST",
                headers: {
                    "Api-Key": process.env.PINECONE_API_KEY,
                    "Content-Type": "application/json",
                    "X-Pinecone-API-Version": "2026-07"
                },
                body: JSON.stringify({
                    documents
                })
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(JSON.stringify(result));
        }

        console.log("Documents uploaded successfully!");
        console.log(result);

    } catch (error) {
        console.error("Ingestion failed:", error);
        process.exitCode = 1;
    }
}

ingest();
