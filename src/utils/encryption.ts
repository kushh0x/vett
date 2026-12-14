import "dotenv/config";
import crypto from "crypto";

const getEncryptionKey = () => {

    const key = process.env.GITHUB_TOKEN_ENCRYPTION_KEY;

    if (!key || !/^[a-f0-9]{64}$/i.test(key)) {
        throw new Error("GITHUB_TOKEN_ENCRYPTION_KEY must be 32 bytes in hexadecimal format");
    }
    return Buffer.from(key, "hex");
};

export const encryptToken = (token: string): string => {
    
    const iv = crypto.randomBytes(12); // Initialization Vector
    const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);

    const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();

    // Format: iv.authTag.encryptedData
    return [iv.toString("hex"), authTag.toString("hex"), encrypted.toString("hex")].join(".");
};

export const decryptToken = (encryptedToken: string): string => {
    const [ivHex, authTagHex, encryptedHex] = encryptedToken.split(".");
    if (!ivHex || !authTagHex || !encryptedHex) {
        throw new Error("Invalid encrypted token format");
    }

    const decipher = crypto.createDecipheriv("aes-256-gcm", getEncryptionKey(), Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(authTagHex, "hex"));

    const decrypted = Buffer.concat([decipher.update(Buffer.from(encryptedHex, "hex")), decipher.final()]);
    return decrypted.toString("utf8");
};