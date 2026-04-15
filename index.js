// const uri = "mongodb+srv://smart_deals:6gn4veyiDBoOzUuW@cluster0.all6suz.mongodb.net/?appName=Cluster0";
const express = require("express");
const cors = require("cors");
require("dotenv").config()
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const app = express();
const port = process.env.PORT || 3000;

var admin = require("firebase-admin");

var serviceAccount = require("./smart-deals-x-firebase-admin.json");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

// middleware
app.use(cors());
app.use(express.json());

const verifyFireBaseToken = async(req, res, next) => {
  // console.log(req.headers.authorization);

  if(!req.headers.authorization) {
    return res.status(401).send({message: "unauthorized access"})
  }
  const token = req.headers.authorization.split(" ")[1]
  // console.log("token", token);

  if(!token) {
    return res.status(401).send({message: "unauthorize access"})
  }


  try {
    const userInfo = await admin.auth().verifyIdToken(token)
    req.token_email = userInfo.email
    next()
  } catch (error) {
    return res.status(401).send({message: "unauthorize access"})
  }
}

// database Connect
const uri =
  `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.all6suz.mongodb.net/?appName=Cluster0`;
// const uri =
//   "mongodb+srv://smart_deals:6gn4veyiDBoOzUuW@cluster0.all6suz.mongodb.net/?appName=Cluster0";

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    // connect the client to the server
    await client.connect();

    const productsCollectionDB = client.db("smart_db").collection("products");
    const bidsCollectionDB = client.db("smart_db").collection("bids");
    const usersCollectionDB = client.db("smart_db").collection("users");

    // User Api
    app.post("/users", async (req, res) => {
      const newUsers = req.body;
      const email = req.body.email;
      const query = { email: email };
      const existingUser = await usersCollectionDB.findOne(query);
      if (existingUser) {
        res.send({ message: "User already existing" });
      } else {
        const result = await usersCollectionDB.insertOne(newUsers);
        res.send(result);
      }
    });

    app.patch("/users", async (req, res) => {
      console.log(req.body);
      const { email, lastSignInTime } = req.body;
      const filter = { email };
      const updateUser = {
        $set: {
          lastSignInTime,
        },
      };
      const result = await usersCollectionDB.updateOne(filter, updateUser);
      res.send(result);
    });

    // single product
    app.get("/products",  async (req, res) => {
      const email = req.query.email;
      const query = {};
      if (email) {
        // if(email !== req.token_email) {
        //   return res.status(403).send({message: "forbidden access"})
        // }
        query.email = email;
      }
      const cursor = productsCollectionDB.find(query).sort({ price_min: 1 });
      const result = await cursor.toArray();
      res.send(result);
    });

    app.get("/recentProducts", async (req, res) => {
      const cursor = productsCollectionDB
        .find()
        .limit(6)
        .sort({ created_at: -1 });
      const result = await cursor.toArray();
      res.send(result);
    });

    // single product
    app.get("/products/:id", async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await productsCollectionDB.findOne(query);
      res.send(result);
    });

    // create products
    app.post("/products", async (req, res) => {
      const newProducts = req.body;
      const result = await productsCollectionDB.insertOne(newProducts);
      res.send(result);
    });

    // patch products
    app.patch("/products/:id", async (req, res) => {
      const id = req.params.id;
      const filter = { _id: new ObjectId(id) };
      const updatedProduct = req.body;
      const options = { upsert: true };
      const updateDocument = {
        $set: updatedProduct,
      };
      const result = await productsCollectionDB.updateOne(
        filter,
        updateDocument,
        options,
      );
      res.send(result);
    });

    // delete products
    app.delete("/products/:id", async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await productsCollectionDB.deleteOne(query);
      res.send(result);
    });

    // bids related api

    // all bids get
    app.get("/bids", verifyFireBaseToken,  async (req, res) => {
 
      const email = req.query.email;
      // console.log(req);
      const query = {};
      if (email) {
        // console.log(req.token_email);
        if(email !== req.token_email){
          return res.status(403).send({message: "forbidden access"})
        }
        query.buyer_email = email;
      }
      const cursor = bidsCollectionDB.find(query);
      const result = await cursor.toArray();
      res.send(result);
    });

    // product for bids
    app.get("/products/bids/:id", async (req, res) => {
      const id = req.params.id;
      const query = { product: id };
      const cursor = bidsCollectionDB.find(query).sort({ bid_price: -1 });
      const result = await cursor.toArray();
      res.send(result);
    });

    // bids from login use by email

    // app.get("/bids", async (req, res) => {
    //   const query = {};
    //   if (query.email) {
    //     query.buyer_email = email;
    //   }
    //   const cursor = bidsCollectionDB.find(query);
    //   const result = await cursor.toArray();
    //   res.send(result);
    // });

    // bids post api
    app.post("/bids", async (req, res) => {
      const newBids = req.body;
      const result = await bidsCollectionDB.insertOne(newBids);
      res.send(result);
    });

    // bids Update

    app.patch("/bids/accept/:id", async (req, res) => {
      const bidId = req.params.id;

      const bid = await bidsCollectionDB.findOne({
        _id: new ObjectId(bidId),
      });

      if (!bid) {
        return res.status(404).send({ message: "Bid not found" });
      }

      // ✅ check bid already confirmed
      if (bid.status === "confirmed") {
        return res.status(400).send({
          message: "Bid already accepted",
        });
      }

      const product = await productsCollectionDB.findOne({
        _id: new ObjectId(bid.product),
      });

      // ✅ check product already sold
      if (product.status === "sold") {
        return res.status(400).send({
          message: "Product already sold",
        });
      }

      // 🔥 update bid
      await bidsCollectionDB.updateOne(
        { _id: new ObjectId(bidId) },
        { $set: { status: "confirmed" } },
      );

      // 🔥 update product
      await productsCollectionDB.updateOne(
        { _id: new ObjectId(bid?.product) },
        { $set: { status: "sold" } },
      );

      // 🔥 delete others
      await bidsCollectionDB.deleteMany({
        product: bid.product,
        _id: { $ne: new ObjectId(bidId) },
      });

      res.send({
        success: true,
        message: "Bid accepted successfully",
      });
    });

    // bids Delete

    app.delete("/bid/:id", async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await bidsCollectionDB.deleteOne(query);
      res.send(result);
    });

    // sent a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log(
      "Pinged your deployment. You successfully connected to MongoDB!",
    );
  } finally {
  }
}
run().catch(console.dir);

// Testing api hit
app.get("/", (req, res) => {
  res.send("Welcome Smart Deals server side");
});

app.listen(port, () => {
  console.log(`server connection on ${port}`);
});
