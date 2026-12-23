
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const { Pinecone } = require("@pinecone-database/pinecone");
const { MongoClient } = require("mongodb");

const {
    PINECONE_API_KEY,
    PINECONE_INDEX,
    MONGO_URI
} = process.env;

if (!PINECONE_API_KEY || !PINECONE_INDEX || !MONGO_URI) {
    throw new Error("Missing required environment variables");
}

const BATCH_SIZE = 96;

async function main() {
    const mongoClient = new MongoClient(MONGO_URI);

    try {
        // 1. Connect to MongoDB
        await mongoClient.connect();

        console.log("MongoDB connected");

        const db = mongoClient.db("shopmate");
        const collection = db.collection("products");

        // 2. Connect to Pinecone
        const pinecone = new Pinecone({
            apiKey: PINECONE_API_KEY
        });

        const index = pinecone.index({
            name: PINECONE_INDEX,
            namespace: "products"
        });

        console.log("Pinecone connected");

        // 3. Fetch products from MongoDB
        const cursor = collection.find({});

        let batch = [];
        let totalUploaded = 0;

        // 4. Upload products in batches
        async function uploadBatch(products) {

            const documents = products.map(product => {

                const name = product.name || "";
                const description = product.description || "";
                const category = product.category || "";

                return {
                    _id: product._id.toString(),

                    // Full-text searchable field
                    title: name,

                    // Pinecone generates embeddings
                    chunk_text: [
                        `Product Name: ${name}`,
                        `Description: ${description}`,
                        `Category: ${category}`
                    ].join(". "),

                    // Additional metadata
                    category,
                    price: product.price ?? 0
                };
            });

            await index.documents.upsert({
                documents
            });

            totalUploaded += documents.length;

            console.log(
                `Uploaded ${totalUploaded} products`
            );
        }

        for await (const product of cursor) {

            batch.push(product);

            if (batch.length === BATCH_SIZE) {
                await uploadBatch(batch);
                batch = [];
            }
        }

        // Upload remaining products
        if (batch.length > 0) {
            await uploadBatch(batch);
        }

        console.log("--------------------------------");
        console.log("Product indexing completed");
        console.log("Total products:", totalUploaded);
        console.log("--------------------------------");

    } catch (error) {

        console.error("Indexing failed:", error);

    } finally {

        await mongoClient.close();
        console.log("MongoDB connection closed");
    }
}

main();
