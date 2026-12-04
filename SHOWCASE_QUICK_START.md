# Workflow Showcase - Quick Start

## Access the Demo

1. Log into the dashboard
2. Click **"Workflow Showcase"** in the left sidebar
3. Start at "Customer Inquiry" stage
4. Click through stages or select documents

---

## The 6 Workflow Stages

### 1️⃣ Customer Inquiry (📧)
**Duration:** 1-2 days  
**Document:** Customer requirements and contact details  
**Sample Data:** Precision Manufacturing Co., 500 units, $125K order

### 2️⃣ Order Confirmation (📋)  
**Duration:** 1-2 days  
**Document:** Sales order with PO linkage  
**Shows:** Order approval and delivery terms

### 3️⃣ Design & Development (📐)
**Duration:** 20 days  
**Documents:** Design plan → inputs → outputs  
**Shows:** Requirements → design flow → verification

### 4️⃣ Production Execution (🏭)
**Duration:** 25 days  
**Documents:** Route card → daily tracking → assembly → welding  
**Shows:** Work order creation → production management

### 5️⃣ Quality & Testing (🧪)
**Duration:** 5 days  
**Documents:** Incoming QC → in-process → pressure test → final QC  
**Shows:** 75-bar hydro test, 94% first-pass yield

### 6️⃣ Delivery & Closure (📦)
**Duration:** 2-3 days  
**Documents:** Stock register → dispatch → billing  
**Shows:** Process completion and customer handoff

---

## Key Features

| Feature | How to Use |
|---------|-----------|
| **Navigate Stages** | Click stage buttons at top or use Previous/Next |
| **View Documents** | Click document buttons to see sample data |
| **Copy Data** | Use "Copy Data" button to copy JSON |
| **See Progress** | Check progress bar showing your position |
| **View ROI** | Click "Show ROI" button for business metrics |
| **Review Metrics** | Right panel shows lead time, efficiency, documents |

---

## Sample Numbers (For This Order)

| Metric | Value |
|--------|-------|
| **Lead Time** | 50 days (10 days faster than 60-day target) |
| **Production Efficiency** | 96% |
| **First Pass Yield** | 94% |
| **On-Time Delivery** | 100% |
| **Customer Satisfaction** | 98% |
| **Total Documents** | 28 |
| **Defect Rate** | 0.06% |

---

## Business ROI Breakdown

### Total ROI: **$21,200**

**Cost Optimization:** $6,000
- Unit cost: $247.50 vs baseline $277.50

**Lead Time Savings:** $7,500  
- 10 days saved × $500/day operational cost

**Quality Improvements:** $7,700
- Reduced defects save rework and material costs

---

## Documents Included

**Customer Interaction (2)**
- Customer Inquiry
- Sales Order

**Design Phase (3)**
- Design Planning
- Design Inputs
- Design Outputs

**Production Phase (5)**
- Route Card
- Daily Production Report
- Assembly Checklist
- Welding Log
- Special Process Validation

**Quality Phase (4)**
- Incoming Inspection
- In-Process Inspection
- Hydro Test Report
- Final Inspection

**Closure Phase (3)**
- Stock Register
- Customer Debit Note
- And more...

---

## 5-Minute Demo Script

**Intro (30 sec):**
"Here's how the system works from customer inquiry through delivery. We're tracking a 500-unit order for pressure vessels."

**Walk Through Stages (3 min):**
- Click Inquiry → "Customer requirements captured"
- Click Order → "PO linked automatically"
- Click Design → "Design requirements flow from customer"
- Click Production → "Daily tracking with efficiency metrics"
- Click Quality → "Multiple QC checkpoints - 94% first pass yield"
- Click Delivery → "Complete documentation for customer"

**ROI Impact (1.5 min):**
- Click "Show ROI"
- "This order shows $21,200 in savings"
- "50% from cost reduction, 35% from lead time, 35% from quality"
- "100% on-time delivery, 98% satisfaction"

---

## 10-Minute Deep Dive Script

**Overview (1 min):** Explain 6-stage workflow

**Design Phase (2 min):**
- Show how customer inquiry becomes design inputs
- Show design output with specs (SS304L, 3.2mm wall, etc.)
- Emphasize automatic requirements traceability

**Production Phase (2 min):**
- Show route card with work sequence
- Show daily production report (48 units/day, 96% efficiency)
- Show assembly checklist with all QC items
- Show welding log with procedure certification

**Quality Phase (2 min):**
- Show incoming inspection of materials
- Show hydro pressure test at 75 bar (1.5x working pressure)
- Show final inspection checkpoints
- Emphasize 94% first-pass yield

**Metrics (2 min):**
- Show ROI dashboard
- Explain cost savings calculation
- Show lead time acceleration
- Highlight customer satisfaction score

**Close (1 min):**
"You can see how the system handles the entire process automatically with complete documentation and traceability."

---

## Customization Quick Tips

**Change Product Name:**
Edit `/lib/showcase-data.ts` line ~15:
```typescript
product_type: 'Your Product Name'
```

**Change Customer:**
Line ~11:
```typescript
customer_name: 'Your Customer Name'
```

**Change Quantities:**
Line ~16:
```typescript
quantity: 1000  // Change to your numbers
```

**Adjust Costs:**
Edit ROIDashboard.tsx around line ~80:
```typescript
const costPerUnit = 250  // Change this
```

---

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| ← / → | Move between stages (if available) |
| Click document | View details |
| Copy button | Copy JSON data |

---

## Mobile Preview

The showcase is **fully responsive**:
- Desktop: Full side-by-side layout
- Tablet: Stacked layout
- Mobile: Single column, all features work

---

## Troubleshooting

**"Can't see documents?"**
→ Make sure you've selected a stage first, then click a document button

**"ROI numbers look wrong?"**
→ These are sample numbers; adjust in ROIDashboard.tsx for your business model

**"Page looks broken?"**
→ Clear cache and refresh, or check browser console for errors

---

## Success Metrics

This showcase successfully demonstrates:

✅ **Complete process visibility** - All 6 stages visible  
✅ **Automatic documentation** - 28 documents with zero manual entry  
✅ **Quality tracking** - Inspection at each stage  
✅ **Efficiency metrics** - KPIs visible throughout  
✅ **Business ROI** - Real cost savings demonstrated  
✅ **Ease of use** - Intuitive navigation  
✅ **Compliance ready** - Full audit trail capability  

---

## Ready to Present?

- [ ] Reviewed all 6 stages
- [ ] Understood the sample data context
- [ ] Know the KPIs to highlight
- [ ] Practiced the demo script
- [ ] Bookmarked `/dashboard/showcase` URL
- [ ] Ready to customize for your customer

**You're ready to impress! 🚀**
