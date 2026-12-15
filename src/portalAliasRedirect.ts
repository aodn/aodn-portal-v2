// Runs from index.html before the module scripts. An alias host navigates
// away before the browser requests the app chunks. The hash is only available
// here; the CloudFront 301 on /details/* covers the path and query.
export const portalAliasRedirectScript = (aliasObject: string): string => {
  return `<script>
(function () {
  const origin = ${aliasObject}[location.hostname];
  if (!origin) {
    return;
  }
  location.replace(
    origin + location.pathname + location.search + location.hash
  );
})();
</script>`;
};
