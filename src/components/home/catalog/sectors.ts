/**
 * The four sector "pages" of the catalogue. Specimen values are sample data
 * drawn on the plates to show what each system tracks; they are labelled as
 * such wherever they appear.
 */
export interface CatalogSector {
  code: string;
  sector: string;
  /** Matches `products.category` so the hero can show a real system in stock. */
  category: string;
  /** Search term for the store when nothing is in stock for this industry. */
  query: string;
  system: string;
  line: string;
  sheets: { name: string; note: string }[];
  specimen: { label: string; value: string }[];
  free: { title: string; blurb: string; source: string };
}

export const catalogSectors: CatalogSector[] = [
  {
    code: "TW-101",
    sector: "Hospitals & clinics",
    category: "Hospital and Healthcare Systems",
    query: "hospital",
    system: "Hospital KPI system",
    line: "Bed occupancy, revenue per bed, patient flow and collections, worked out from the entries your records clerk already makes.",
    sheets: [
      { name: "Dashboard", note: "Monthly KPIs, charted" },
      { name: "Bed occupancy", note: "By ward, by day" },
      { name: "Revenue & billing", note: "Per bed, per service" },
      { name: "Patient flow", note: "Admissions to discharge" },
    ],
    specimen: [
      { label: "Bed occupancy", value: "78%" },
      { label: "Revenue per bed", value: "$2,400/mo" },
      { label: "Patients per day", value: "142" },
      { label: "Collection rate", value: "87%" },
    ],
    free: {
      title: "Hospital KPI Dashboard",
      blurb: "Bed occupancy, wait times and revenue per bed for a clinic or small hospital.",
      source: "healthcare",
    },
  },
  {
    code: "TW-102",
    sector: "NGOs & non-profits",
    category: "NGO and Grant Management Systems",
    query: "grant",
    system: "Grant & donor tracker",
    line: "Every grant, deliverable and donor report in one workbook, so the quarterly report takes an afternoon, not a week.",
    sheets: [
      { name: "Grant register", note: "Donor, amount, period" },
      { name: "Budget vs actual", note: "Per budget line" },
      { name: "Deliverables", note: "Due dates and status" },
      { name: "Donor report", note: "Prints on one page" },
    ],
    specimen: [
      { label: "Active grants", value: "12" },
      { label: "Funds disbursed", value: "$184K" },
      { label: "Beneficiaries", value: "3,420" },
      { label: "Spend rate", value: "64%" },
    ],
    free: {
      title: "NGO Grant Tracker",
      blurb: "Grants, deliverables and donor deadlines on one sheet.",
      source: "ngo",
    },
  },
  {
    code: "TW-103",
    sector: "Schools & colleges",
    category: "Education Management Systems",
    query: "school",
    system: "School fee manager",
    line: "Fees collected, balances owed and enrolment by class. The bursar can answer any parent's question in seconds.",
    sheets: [
      { name: "Fee ledger", note: "Every payment, receipted" },
      { name: "Arrears", note: "Who owes, how long" },
      { name: "Enrolment", note: "By class and term" },
      { name: "Term summary", note: "For the board" },
    ],
    specimen: [
      { label: "Students enrolled", value: "847" },
      { label: "Collected this term", value: "$214K" },
      { label: "Outstanding", value: "$32K" },
      { label: "Collection rate", value: "87%" },
    ],
    free: {
      title: "School Fee Manager",
      blurb: "Fee collection, arrears and enrolment for a single school.",
      source: "education",
    },
  },
  {
    code: "TW-104",
    sector: "Small businesses",
    category: "Small Business Operating Systems",
    query: "cash flow",
    system: "12-month cash-flow planner",
    line: "Forecast a year of cash, see your runway, and walk into the bank or an investor meeting with the charts already done.",
    sheets: [
      { name: "Forecast", note: "12 months, by line" },
      { name: "Expenses", note: "Fixed and variable" },
      { name: "Runway", note: "Charted automatically" },
      { name: "Summary", note: "One page for investors" },
    ],
    specimen: [
      { label: "Monthly revenue", value: "$48K" },
      { label: "Monthly burn", value: "$31K" },
      { label: "Runway", value: "9 months" },
      { label: "Recurring share", value: "62%" },
    ],
    free: {
      title: "SME Cash-Flow Planner",
      blurb: "Twelve months of cash in and out, with your runway charted.",
      source: "business",
    },
  },
];
