
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const cloudinary = require("../config/cloudinary");
const prisma = require("../config/prisma");

const products = [
    {
        id: 1,
        name: "Wireless Headphones",
        filename: "672cc1f7-33c0-43be-b53e-0cf653c4d9a2.webp"
    },
    {
        id: 2,
        name: "Smart Watch",
        filename: "9fd9156e-5094-4692-90f0-cc3500478dd3.webp"
    },
    {
        id: 3,
        name: "Furniture",
        filename: "f7dabe85-60f8-4c8d-94dd-2cfe38f56dbd.webp"
    },
    {
        id: 4,
        name: "Sunscreen",
        filename: "7f0dd832-047e-4312-bd84-9b257e86f056.webp"
    }
];

async function migrateImages() {
    try {
        console.log("Starting Cloudinary image migration...\n");

        for (const product of products) {
            const imagePath = path.join(
                __dirname,
                "../uploads/products",
                product.filename
            );

            if (!fs.existsSync(imagePath)) {
                throw new Error(`Image not found: ${imagePath}`);
            }

            const existing = await prisma.product.findUnique({
                where: { id: product.id }
            });

            if (!existing) {
                throw new Error(`Product not found: ${product.name}`);
            }

            if (existing.name !== product.name) {
                throw new Error(`Product ID/name mismatch: ${product.name}`);
            }

            if (existing.imageUrl?.startsWith("https://res.cloudinary.com/")) {
                console.log(`Already migrated: ${product.name}`);
                continue;
            }

            const uploaded = await cloudinary.uploader.upload(imagePath, {
                folder: "shopease/products",
                resource_type: "image",
                public_id: path.parse(product.filename).name,
                overwrite: true
            });

            await prisma.product.update({
                where: { id: product.id },
                data: { imageUrl: uploaded.secure_url }
            });

            console.log(`Uploaded successfully: ${product.name}`);
            console.log(uploaded.secure_url + "\n");
        }

        console.log("Image migration completed!");

    } catch (error) {
        console.error("Migration failed:", error.message);
        process.exitCode = 1;
    } finally {
        await prisma.$disconnect();
    }
}

migrateImages();
