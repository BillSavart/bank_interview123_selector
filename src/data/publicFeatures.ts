// Public availability only. Re-enable here and rebuild web + API together.
// Never use these flags to filter stored records, migrations, or backups.
export const publicFeatures = {
  experience: false,
  salary: false,
  games: false,
};

export function isPublicPathEnabled(pathname: string) {
  const [, root, resource] = pathname.split('/');
  if (root === 'experience' || root === 'e') return publicFeatures.experience;
  if (root === 'salary') return publicFeatures.salary;
  if (['check-game', 'number-trainer', 'checkgame'].includes(root)) return publicFeatures.games;
  if (root === 'api') {
    if (['posts', 'post-comments', 'sitemap-posts.xml'].includes(resource)) return publicFeatures.experience;
    if (resource === 'checkgame' || resource === 'numbergame') return publicFeatures.games;
  }
  return true;
}
