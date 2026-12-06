// Guide: the six sync steps and the five points where the ADP
// implementation consultant steps in. Short, simple words.
export default function GuidePage() {
  const steps = [
    {
      n: "1",
      title: "Log in to Deltek",
      text: "The middleware signs in to Deltek with the login from Connections and keeps the token for this run.",
    },
    {
      n: "2",
      title: "Read approved time",
      text: "It asks Deltek for approved time entries only. Drafts and submitted-but-not-approved weeks are not sent.",
    },
    {
      n: "3",
      title: "Find the ADP worker",
      text: "Each Deltek employee ID is changed to the ADP associate ID using the cross-reference table. A line with no link fails here and is never sent.",
    },
    {
      n: "4",
      title: "Map paycodes",
      text: "Each Deltek pay type is changed to the matching ADP paycode using the mapping table. A line with no mapping fails here and is never sent.",
    },
    {
      n: "5",
      title: "Open the ADP batch",
      text: "The middleware opens (or creates) the ADP payroll batch for the pay period, then posts the lines to it.",
    },
    {
      n: "6",
      title: "Post and mark sent",
      text: "ADP answers per line: accepted, rejected, or duplicate. Accepted lines are recorded, then Deltek timesheets are marked Sent or Part Sent.",
    },
  ];

  const points = [
    {
      title: "At the start",
      text: "The consultant agrees what the integration must do: which time moves over, which pay period, and who approves what.",
    },
    {
      title: "When designing the mapping",
      text: "The consultant sets up the paycode mapping and the employee cross-reference, and decides what happens to lines that do not match.",
    },
    {
      title: "When building and testing",
      text: "The consultant checks the sync with sample data: good lines, unmapped paycodes, missing workers, expired tokens, and an ADP outage.",
    },
    {
      title: "At go-live",
      text: "The consultant watches the first real sync, checks the batch totals in ADP, and confirms the first payroll run is right.",
    },
    {
      title: "When it breaks or changes",
      text: "The consultant reads the run log, fixes the mapping or the link, re-sends only the failed lines, and updates the setup when a paycode or a worker changes.",
    },
  ];

  return (
    <div>
      <h2 className="text-xl font-bold mb-2">Guide</h2>
      <p className="text-sm text-gray-600 mb-6">
        How approved time moves from Deltek to ADP, and where the ADP
        implementation consultant steps in.
      </p>

      <h3 className="font-bold mb-3">The six sync steps</h3>
      <div className="space-y-3 mb-8">
        {steps.map((s) => (
          <div key={s.n} className="bg-white border rounded p-4 flex gap-4">
            <span className="text-2xl font-bold text-blue-700">{s.n}</span>
            <div>
              <p className="font-bold">{s.title}</p>
              <p className="text-sm text-gray-600">{s.text}</p>
            </div>
          </div>
        ))}
      </div>

      <h3 className="font-bold mb-3">
        Five points where the ADP implementation consultant steps in
      </h3>
      <div className="space-y-3">
        {points.map((p) => (
          <div key={p.title} className="bg-white border rounded p-4">
            <p className="font-bold">{p.title}</p>
            <p className="text-sm text-gray-600">{p.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
