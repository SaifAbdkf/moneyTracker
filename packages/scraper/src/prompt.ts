import readline from 'node:readline/promises';

export async function ask(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`\n👉 ${question} `);
  rl.close();
  return answer.trim();
}

export async function waitForEnter(message: string): Promise<void> {
  await ask(`${message} — press Enter to continue`);
}
