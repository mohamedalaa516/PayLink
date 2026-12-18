#### 3. 1-Page Deployment Comparison (`docs/deployment-comparison.md`)

Paste into **`docs/deployment-comparison.md`**:

```markdown
# PayLink Deployment Options Comparison (1-Page Analysis)

PayLink's production stack consists of five containerized components: the **NestJS API (`app`)**, **PostgreSQL 17 (`db`)**, and three external/mock biller services (**ElectroCo**, **AquaCo**, **TopUpNet**), plus an event broker/worker in Phase 2. Below is an engineering comparison of our **Local Docker Compose** deployment against two production cloud topologies: a **Single Cloud Virtual Machine** and a **Managed Container Service**.

---

## Side-by-Side Comparison

| Dimension | Option A: Local Docker Compose (Current Dev/Demo) | Option B: Cloud VM (e.g., AWS EC2 `t3.medium` / DigitalOcean Droplet + Docker Compose) | Option C: Managed Container Service (e.g., AWS ECS Fargate + RDS PostgreSQL Multi-AZ) |
| :--- | :--- | :--- | :--- |
| **Estimated Monthly Cost** | **$0/mo** (runs on developer laptop; electricity/ISP only) | **~$35–$65/mo** (~1,750–3,250 EGP/mo: 2 vCPU / 4 GB RAM VM + 50 GB SSD + automated snapshots) | **~$140–$260/mo** (~7,000–13,000 EGP/mo: 2× Fargate tasks, Application Load Balancer, RDS `db.t4g.medium` Multi-AZ, CloudWatch) |
| **Scaling Model** | **None (local bound):** Single host CPU/RAM; suitable only for development, CI verification, and local `k6` benchmarks. | **Vertical only (manual):** Resize VM tier during maintenance window; downtime required to upgrade instance type. Cannot scale API independently from DB. | **Automatic Horizontal Scaling:** Auto-scales NestJS containers from 2 to 20+ tasks on CPU/RPS spikes (e.g., monthly utility due dates) with zero downtime; RDS scales storage & read replicas independently. |
| **Availability & Failover** | **Single point of failure:** Laptop sleep, reboot, or home ISP outage takes PayLink completely offline. | **Single AZ / Single Host:** Host hardware failure or OS reboot causes total downtime until restored from backup (~15–30 min RTO). | **High Availability (99.95%+):** Multi-AZ container placement behind a health-checked load balancer + automatic RDS standby failover (< 60s) with zero ledger data loss. |
| **Deployment & Rollback** | Local PowerShell script (`deploy-local.ps1`) tags `paylink-app:previous` and reverts via `rollback.ps1` in ~5s. | SSH/GitHub Actions pulls tagged container image and restarts Compose; brief connection drop during container swap. | Rolling or Blue/Green deployments built-in; automatic rollback if `/health` checks fail on new task revision. |
| **Security & Financial Risk** | **High risk for real money:** No TLS termination, no private VPC isolation, secrets stored in local `.env`/Compose files, no automated off-site ledger backups. | **Medium risk:** Developer must manually patch Linux OS, configure UFW/TLS (Nginx + Let's Encrypt), manage secrets, and monitor PostgreSQL backups. | **Low operational risk:** Managed OS patching, private subnets for PostgreSQL, AWS Secrets Manager for HMAC keys (`ELECTROCO_HMAC_SECRET`), encrypted automated point-in-time recovery (PITR) for the financial ledger. |
| **Operational Complexity** | **Very Low:** Two commands (`docker compose up -d --build`) work identically on any laptop. | **Low–Medium:** Familiar Docker Compose workflow, but manual server maintenance and monitoring. | **Medium–High:** Requires IaC (Terraform/CDK), VPC/IAM setup, and container registry (ECR) integration. |

---

## Recommendation for PayLink

1. **Academic Demo & CI Verification (Today):** **Option A (Local Docker Compose)** paired with our GitHub Actions pipeline is ideal—zero cloud spend, reproducible across every teammate's laptop, and verifies full-stack `/health` and `k6` load targets cleanly.
2. **Early Pilot / Staging (< 5,000 daily transactions):** **Option B (Cloud VM)** offers the fastest path to a public HTTPS URL for mobile-app testing and external TopUpNet webhook delivery at under $65/month, provided automated daily `pg_dump` backups are pushed to object storage.
3. **Production Launch in Egypt (Real Wallet Funds & Peak Billing Days):** **Option C (Managed Container Service + Multi-AZ Managed PostgreSQL)** is mandatory. Because PayLink holds customer wallet funds and faces sharp month-end electricity/water payment spikes (100+ req/s, NFR-2), automatic horizontal scaling, Multi-AZ failover, Secrets Manager for biller HMAC keys, and PostgreSQL point-in-time recovery outweigh the higher monthly cost by eliminating catastrophic ledger-loss and outage risks.