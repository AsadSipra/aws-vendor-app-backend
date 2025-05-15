<div align="center">

# ☁️ Vendor Trackor — Backend

**A fully serverless AWS infrastructure — Cognito auth, API Gateway, Lambda, and DynamoDB — defined with the AWS CDK.**

[![AWS CDK](https://img.shields.io/badge/AWS_CDK-2.x-FF9900?style=flat-square&logo=amazonaws&logoColor=white)](https://aws.amazon.com/cdk/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.x-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![AWS Lambda](https://img.shields.io/badge/AWS_Lambda-Node.js-FF9900?style=flat-square&logo=awslambda&logoColor=white)](https://aws.amazon.com/lambda/)
[![DynamoDB](https://img.shields.io/badge/Amazon_DynamoDB-NoSQL-4053D6?style=flat-square&logo=amazondynamodb&logoColor=white)](https://aws.amazon.com/dynamodb/)
[![Cognito](https://img.shields.io/badge/Amazon_Cognito-Auth-DD344C?style=flat-square&logo=amazoncognito&logoColor=white)](https://aws.amazon.com/cognito/)

[Overview](#-overview) • [Tech Stack](#-tech-stack) • [Architecture](#-architecture) • [API Reference](#-api-reference) • [Folder Structure](#-folder-structure) • [Setup](#-setup-guide) • [Scripts](#-available-scripts)

</div>

---

## 📖 Overview

This repository provisions the **entire serverless backend** for Vendor Trackor using the **AWS Cloud Development Kit (CDK)** — a single `BackendStack` that stands up authentication, a REST API, compute, storage, and even hosts the built frontend behind a CDN.

| | |
|---|---|
| 🔐 **Auth** | Amazon Cognito User Pool (email sign-in, self sign-up, hosted domain) |
| 🌐 **API** | API Gateway REST API, secured by a Cognito authorizer |
| ⚡ **Compute** | 3 Lambda functions (Node.js, bundled with esbuild via `NodejsFunction`) |
| 🗄️ **Data** | DynamoDB table (`VendorTable`), on-demand billing |
| 🚀 **Hosting** | S3 bucket + CloudFront distribution serving the static frontend build |
| 🏗️ **IaC** | 100% TypeScript, defined and deployed with AWS CDK v2 |

---

## 🧱 Tech Stack

| Layer | Technology |
|---|---|
| Infrastructure as Code | [AWS CDK v2](https://docs.aws.amazon.com/cdk/v2/guide/home.html) (`aws-cdk-lib`) |
| Language | TypeScript, run via [`tsx`](https://github.com/privatenumber/tsx) |
| Compute | AWS Lambda (`aws-cdk-lib/aws-lambda-nodejs`, esbuild bundling) |
| Auth | Amazon Cognito (User Pool + Hosted UI domain + App Client) |
| API | Amazon API Gateway (REST API + `CognitoUserPoolsAuthorizer`) |
| Database | Amazon DynamoDB (pay-per-request) |
| SDK | AWS SDK v3 — `@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb` |
| Static Hosting | Amazon S3 + Amazon CloudFront |
| Testing | Jest + `@swc/jest` |

---

## 🏗️ Architecture

```mermaid
flowchart TB
    Client["🌐 Browser<br/>(Frontend App)"]

    subgraph Auth["🔐 Authentication"]
        UserPool["Cognito User Pool<br/>VendorUserPool"]
        Domain["Hosted UI Domain"]
        Client2["User Pool Client"]
    end

    subgraph API["🌐 API Layer"]
        Gateway["API Gateway<br/>Vendor Service"]
        Authorizer["Cognito Authorizer"]
    end

    subgraph Compute["⚡ Compute (Lambda)"]
        CreateFn["CreateVendorLambda"]
        GetFn["GetVendorsLambda"]
        DeleteFn["DeleteVendorLambda"]
    end

    DB[("🗄️ DynamoDB<br/>VendorTable<br/>PK: vendorId")]

    subgraph Hosting["🚀 Static Hosting"]
        S3["S3 Bucket<br/>VendorFrontendBucket"]
        CF["CloudFront Distribution"]
    end

    Client -->|Sign in| UserPool
    UserPool --> Client2
    UserPool --> Domain
    Client -->|"Authorization: JWT"| Gateway
    Gateway --> Authorizer
    Authorizer -->|Validates token| UserPool
    Gateway -->|POST /vendors| CreateFn
    Gateway -->|GET /vendors| GetFn
    Gateway -->|DELETE /vendors| DeleteFn
    CreateFn --> DB
    GetFn --> DB
    DeleteFn --> DB

    Client -->|Static assets| CF
    CF --> S3
```

### What `BackendStack` provisions

1. **DynamoDB** — `VendorTable`, partition key `vendorId` (string), on-demand (`PAY_PER_REQUEST`) billing.
2. **Lambda functions** — `createVendor`, `getVendors`, `deleteVendor`, each bundled from `lambda/*.ts` with the table name injected via `TABLE_NAME` env var, and least-privilege IAM grants (`grantReadWriteData` / `grantReadData`).
3. **Cognito** — a `UserPool` with self sign-up and email verification, a hosted domain, and an app client for the frontend.
4. **API Gateway** — a REST API (`Vendor Service`) with CORS enabled for all origins/methods, and every route protected by a `CognitoUserPoolsAuthorizer`.
5. **S3 + CloudFront** — a private S3 bucket deployed with the frontend's static export (`../frontend/out`), fronted by a CloudFront distribution (with SPA-friendly 404→`index.html` handling).
6. **Stack outputs** — `ApiEndpoint`, `User Pool Id`, `User Pool Client Id`, and `CloudFrontURL` are printed after deploy — feed these straight into the frontend's `.env.local`.

---

## 📡 API Reference

Base URL: the `ApiEndpoint` stack output (e.g. `https://xxxxxxxxxx.execute-api.us-east-1.amazonaws.com/prod/`)

> 🔒 All routes require `Authorization: <Cognito ID Token>`.

| Method | Path | Lambda | Description | Body |
|---|---|---|---|---|
| `GET` | `/vendors` | `getVendors.ts` | List all vendors | — |
| `POST` | `/vendors` | `createVendor.ts` | Create a vendor | `{ "name": string, "category": string, "contactEmail": string }` |
| `DELETE` | `/vendors` | `deleteVendor.ts` | Delete a vendor | `{ "vendorId": string }` |

**Vendor record shape:**

```ts
{
  vendorId: string;    // generated by createVendor (crypto.randomUUID)
  name: string;
  category: string;
  contactEmail: string;
  createdAt: string;   // ISO timestamp
}
```

---

## 📁 Folder Structure

```
backend/
├── bin/
│   └── backend.ts           # CDK app entry point — instantiates BackendStack
├── lib/
│   └── backend-stack.ts      # The stack: Cognito, API Gateway, Lambda, DynamoDB, S3/CloudFront
├── lambda/
│   ├── createVendor.ts        # POST /vendors handler
│   ├── getVendors.ts           # GET /vendors handler
│   └── deleteVendor.ts          # DELETE /vendors handler
├── test/
│   └── backend.test.ts          # Jest unit tests for the stack
├── cdk.json                       # CDK Toolkit config (app entrypoint, watch settings)
├── jest.config.js
├── tsconfig.json
└── package.json
```

| File / Folder | Responsibility |
|---|---|
| `lib/backend-stack.ts` | Single source of truth for all AWS resources |
| `lambda/*.ts` | Business logic for each API operation, using AWS SDK v3 |
| `bin/backend.ts` | Wires up the CDK `App` and stack |
| `test/` | Infrastructure assertions (CDK `assertions` + Jest) |

---

## ⚙️ Setup Guide

### 1. Prerequisites

| Requirement | Version |
|---|---|
| Node.js | 18+ (LTS recommended) |
| npm | 9+ |
| AWS CLI | Configured with credentials (`aws configure`) |
| AWS CDK CLI | Bootstrapped in your target account/region |

### 2. Clone & install

```bash
git clone https://github.com/AsadSipra/aws-vendor-app-backend.git
cd aws-vendor-app-backend
npm install
```

### 3. Build the frontend first

The stack deploys `../frontend/out` to S3, so make sure the [frontend](https://github.com/AsadSipra/aws-vendor-app-frontend) is cloned as a **sibling directory** and built:

```bash
cd ../aws-vendor-app-frontend
npm install && npm run build   # produces frontend/out
```

> Expected layout on disk:
> ```
> some-folder/
> ├── aws-vendor-app-backend/
> └── aws-vendor-app-frontend/
> ```

### 4. Bootstrap CDK (first time only)

```bash
npx cdk bootstrap
```

### 5. Deploy

```bash
npx cdk deploy
```

After deployment, copy the printed outputs into the frontend's `.env.local`:

```
ApiEndpoint          →  NEXT_PUBLIC_API_URL
User Pool Id         →  NEXT_PUBLIC_USER_POOL_ID
User Pool Client Id  →  NEXT_PUBLIC_USER_POOL_CLIENT_ID
CloudFrontURL         →  (the live URL of your deployed app)
```

### 6. Useful CDK commands

```bash
npx cdk diff      # Compare deployed stack with current local state
npx cdk synth     # Emit the synthesized CloudFormation template
npx cdk destroy   # Tear down all resources
```

---

## 📜 Available Scripts

| Command | Description |
|---|---|
| `npm run build` | Type-check the project (`tsc`) |
| `npm run watch` | Type-check on file changes |
| `npm run test` | Run Jest unit tests |
| `npm run cdk` | Run the CDK CLI (`cdk <command>`) |

---

## ⚠️ Notes

- `removalPolicy: DESTROY` and `autoDeleteObjects: true` are set on the DynamoDB table and S3 bucket for easy teardown during development — **switch these to `RETAIN`** before using this stack in production.
- The Cognito hosted domain prefix is derived from the AWS account ID (`vendor-trackor-<account>`) to avoid global naming collisions.

---

## 🔗 Related Repository

- 🖥️ **Frontend**: [`aws-vendor-app-frontend`](https://github.com/AsadSipra/aws-vendor-app-frontend) — Next.js + Amplify dashboard

<div align="center">

Built with 🏗️ AWS CDK

</div>
