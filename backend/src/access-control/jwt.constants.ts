// Pinned JWT parameters shared by signing and verification. Access and
// refresh tokens carry different audiences so one can never be presented
// as the other, even if their secrets were ever configured identically.
export const JWT_ALGORITHM = 'HS256' as const;
export const JWT_ISSUER = 'kia-blog';
export const JWT_ACCESS_AUDIENCE = 'kia-blog-access';
export const JWT_REFRESH_AUDIENCE = 'kia-blog-refresh';
