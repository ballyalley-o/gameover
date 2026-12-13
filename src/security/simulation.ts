export const simulationSeed = (value?: number): number => {
  if (value === undefined) return Date.now() | 0
  if (!Number.isInteger(value) || value < -2147483648 || value > 2147483647) {
    throw new Error('Simulation seed must be a signed 32-bit integer')
  }
  return value
}
