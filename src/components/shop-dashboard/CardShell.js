export default function CardShell({ title, action, children }) {
  return (
    <section className="rounded-xl border border-pt-line bg-white p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-pt-sub text-pt-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
