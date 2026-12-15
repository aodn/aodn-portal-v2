// Runs from index.html before the module scripts. An alias host navigates
// away before the browser requests the app chunks. The hash is only available
// here; the CloudFront 301 on /details/* covers the path and query.
export const portalAliasRedirectScript = (aliasObject: string): string => {
  const alias = JSON.stringify(JSON.parse(aliasObject));

  return `<script>
(function () {
  const origin = ${alias}[location.hostname];
  if (!origin) {
    return;
  }
  location.replace(
    origin + location.pathname + location.search + location.hash
  );
})();
</script>`;
};
