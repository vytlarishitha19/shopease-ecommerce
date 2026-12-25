const { PrismaClient } = require("@prisma/client");

const { PrismaPg } = require("@prisma/adapter-pg");

const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL
});

const prisma = new PrismaClient({
    adapter
});

async function connectDatabase() {

    try {

        await prisma.$connect();

        console.log("PostgreSQL connected successfully");

    } catch (error) {

        console.error("Database connection failed:", error);

        throw error;
    }
}

module.exports = {
    prisma,
    connectDatabase
};