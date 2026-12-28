// Works out the GitHub grade and writes it into the banner: node scripts/grade.mjs <banner in> <banner out>
// The formula is the one github-readme-stats uses (MIT). If GitHub can't be reached, the banner is copied as it is.
import { readFile, writeFile } from "node:fs/promises";

const user = process.env.GITHUB_REPOSITORY_OWNER ?? "Abhishek-Punhani";
const [from, to] = process.argv.slice(2);

const query = `query($user: String!, $after: String) { user(login: $user) {
  followers { totalCount } pullRequests { totalCount } issues { totalCount }
  contributionsCollection { totalCommitContributions totalPullRequestReviewContributions }
  repositories(first: 100, after: $after, ownerAffiliations: OWNER, privacy: PUBLIC) { nodes { stargazerCount } pageInfo { hasNextPage endCursor } }
} }`;

async function numbers() {
  let after = null, stars = 0, u;
  do {
    const r = await fetch("https://api.github.com/graphql", {
      method: "POST", signal: AbortSignal.timeout(15000), body: JSON.stringify({ query, variables: { user, after } }),
      headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, "User-Agent": "profile-grade" },
    });
    const d = await r.json();
    if (!d.data?.user) throw new Error(d.errors?.[0]?.message ?? d.message ?? r.status);
    u = d.data.user;
    stars += u.repositories.nodes.reduce((s, n) => s + n.stargazerCount, 0);
    after = u.repositories.pageInfo.hasNextPage ? u.repositories.pageInfo.endCursor : null;
  } while (after);
  const c = u.contributionsCollection;
  return { commits: c.totalCommitContributions, prs: u.pullRequests.totalCount, issues: u.issues.totalCount, reviews: c.totalPullRequestReviewContributions, stars, followers: u.followers.totalCount };
}

function grade(n) {
  const exp = (x) => 1 - 2 ** -x, log = (x) => x / (1 + x);
  const score = (2 * exp(n.commits / 250) + 3 * exp(n.prs / 50) + exp(n.issues / 25) + exp(n.reviews / 2) + 4 * log(n.stars / 50) + log(n.followers / 10)) / 12;
  const top = (1 - score) * 100;
  const level = ["S", "A+", "A", "A-", "B+", "B", "B-", "C+", "C"][[1, 12.5, 25, 37.5, 50, 62.5, 75, 87.5, 100].findIndex((t) => top <= t)];
  return { level, score };
}

let svg = await readFile(from, "utf8");
try {
  const n = await numbers(), g = grade(n);
  console.log(n, g);
  svg = svg.replace(/(id="grade"[^>]*>)[^<]*/, `$1${g.level}`).replace(/--score:[\d.]+/, `--score:${g.score.toFixed(3)}`);
} catch (e) {
  console.warn(`Grade not refreshed (${e.message}). Using the last one.`);
}
await writeFile(to, svg);
