/** Lugar que ve el cliente: la dirección escrita, que suele traer ciudad o vereda y departamento. */
export function proposalPlace(proposal: {
  clientAddress?: string;
  clientCity?: string;
}): string {
  return (proposal.clientAddress || "").trim() || (proposal.clientCity || "").trim();
}
