export function LoadStatus({ failed }: { failed: boolean }) {
  return failed ? (
    <p role="alert" className="mt-8">
      Couldn't load your stats. Check that the server is running.
    </p>
  ) : (
    <p className="mt-8 text-muted">Loading your stats</p>
  );
}
