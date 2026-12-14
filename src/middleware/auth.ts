import "dotenv/config"
import type { Request , Response , NextFunction } from "express";
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET as string;

declare global {
    namespace Express {
        interface Request {
            userId?: string
        }
    }
}

export const authMiddleware = (req: Request , res: Response , next: NextFunction) => {

    const token = req.cookies.accessToken;

    if(!token) {
        return res.status(401).json({
            message: "Not authenticated. Please log in."
        })
    }

    let decoded;
    try {
        decoded = jwt.verify(token , JWT_SECRET) as {userId: string};
        req.userId = decoded.userId;
        next();

    } catch (error) {
        return res.status(401).json({
            message: "Token expired or invalid",
            code: "TOKEN_EXPIRED"
        })
    }
}
